// ReelLens Gateway — Customer API Edge Function (License Key + Device Binding)
// Deploy: supabase functions deploy app-api --no-verify-jwt (see supabase/config.toml; auth uses opaque session cookie/X-App-Session)
import {
  clearSessionCookie,
  clientIp,
  corsHeaders,
  errorResponse,
  HttpError,
  jsonResponse,
  normalizeKey,
  parseJsonBody,
  redact,
  routeOf,
  safeImageUrl,
  sessionCookie,
  sessionToken,
  sha256Hex,
  verifyOrigin,
} from "../_shared/mod.ts";
import { enforceRateLimit, serviceClient } from "../_shared/supabase.ts";

const PUBLIC_SETTINGS = new Set([
  "brand_name",
  "brand_tagline",
  "telegram_support",
  "logo_url",
  "api_mode",
]);

async function uaHashOf(req: Request): Promise<string> {
  return sha256Hex(req.headers.get("user-agent") ?? "");
}

async function requireSession(req: Request): Promise<Record<string, unknown>> {
  const token = sessionToken(req);
  if (!token) throw new HttpError(401, "App session required.", "no_session");
  const { data, error } = await serviceClient().rpc("resolve_app_session", {
    p_token: token,
    p_ua_hash: await uaHashOf(req),
  });
  if (error) throw new HttpError(503, "Session verification unavailable.");
  const res = (data ?? {}) as Record<string, unknown>;
  if (res.valid !== true) {
    throw new HttpError(401, "Session invalid or revoked.", String(res.code ?? "invalid_session"));
  }
  return res;
}

async function getPublicSettings(): Promise<Record<string, string>> {
  const { data, error } = await serviceClient()
    .from("app_settings")
    .select("key, value")
    .eq("is_secret", false);
  if (error) throw new HttpError(503, "Configuration unavailable.");
  const out: Record<string, string> = {};
  for (const row of (data ?? []) as Array<{ key: string; value: string }>) {
    if (PUBLIC_SETTINGS.has(row.key)) out[row.key] = row.value;
  }
  return out;
}

async function handleAppConfig(req: Request): Promise<Response> {
  const cfg = await getPublicSettings();
  return jsonResponse(req, 200, {
    brand_name: cfg.brand_name || "ReelLens",
    brand_tagline: cfg.brand_tagline || "Private reel insights & analytics",
    telegram_support: cfg.telegram_support || "https://t.me/your_channel",
    logo_url: cfg.logo_url || "",
    api_mode: cfg.api_mode || "live",
  });
}

async function handleCheckKeyStatus(req: Request): Promise<Response> {
  const ip = clientIp(req);
  const body = await parseJsonBody(req, 16_000);
  const key = normalizeKey(body.key ?? body.access_key);
  const fp = String(body.deviceFingerprint ?? body.device_fp ?? "").trim().toUpperCase();

  // KEY_LOGIN / KEY_LOGIN_KEY limits are enforced atomically inside
  // validate_and_bind_key(); do NOT double-count them here (Phase 1.6 H1).
  if (!key) {
    return jsonResponse(req, 400, {
      valid: false,
      code: "invalid_key",
      error: "Please enter a valid access key.",
    });
  }
  const { data, error } = await serviceClient().rpc("validate_and_bind_key", {
    p_raw_key: key,
    p_fingerprint: fp,
    p_user_agent: (req.headers.get("user-agent") ?? "").slice(0, 500),
    p_ip: ip,
    p_device_label: "",
  });
  if (error) throw new HttpError(503, "Login service unavailable.");
  const res = (data ?? {}) as Record<string, unknown>;
  if (res.valid !== true) {
    return jsonResponse(req, Number(res.http_status ?? 403), {
      valid: false,
      code: res.code ?? "invalid_key",
      error: res.error ?? "Login failed.",
    });
  }
  const token = String(res.session_token ?? "");
  return jsonResponse(
    req,
    200,
    {
      valid: true,
      key_hint: res.key_hint,
      label: res.label,
      deviceFingerprint: res.fingerprint,
      session_token: token,
      expires_at: res.expires_at,
    },
    { "Set-Cookie": sessionCookie(token) },
  );
}

async function handleKeyStatus(req: Request): Promise<Response> {
  const token = sessionToken(req);
  if (!token) {
    return jsonResponse(req, 401, { valid: false, code: "no_session" });
  }
  const { data, error } = await serviceClient().rpc("resolve_app_session", {
    p_token: token,
    p_ua_hash: await uaHashOf(req),
  });
  if (error) return jsonResponse(req, 503, { valid: false, code: "service_error" });
  const res = (data ?? {}) as Record<string, unknown>;
  if (res.valid !== true) {
    return jsonResponse(req, 401, {
      valid: false,
      code: res.code ?? "invalid_session",
      error: "This access key is no longer valid.",
    });
  }
  return jsonResponse(req, 200, {
    valid: true,
    key_hint: res.key_hint,
    label: res.label,
    expires_at: res.expires_at,
  });
}

async function handleLogoutDevice(req: Request): Promise<Response> {
  const token = sessionToken(req);
  const ip = clientIp(req);
  if (token) {
    await serviceClient().rpc("logout_current_session", {
      p_token: token,
      p_ua_hash: await uaHashOf(req),
    });
  }
  return jsonResponse(req, 200, { ok: true }, { "Set-Cookie": clearSessionCookie() });
}

async function handleAppLogout(req: Request): Promise<Response> {
  const token = sessionToken(req);
  if (token) {
    await serviceClient().rpc("delete_app_session", { p_token: token });
  }
  return jsonResponse(req, 200, { ok: true }, { "Set-Cookie": clearSessionCookie() });
}

// Manual content mode: /api/instagram-scraper is served entirely from the
// ig_accounts / ig_media tables edited in the Admin Panel. No upstream API,
// no SCRAP_* secrets.

interface MediaRow {
  id: string;
  code: string;
  caption: string;
  thumbnail_url: string;
  video_url: string;
  likes: number | string | null;
  comments: number | string | null;
  shares: number | string | null;
  reposts: number | string | null;
  views: number | string | null;
  taken_at: string;
}

interface AccountRow {
  id: string;
  username: string;
  full_name: string;
  bio: string;
  avatar_url: string;
  category: string;
  website: string;
  external_url: string;
  posts_count: number | string | null;
  followers: number | string | null;
  following: number | string | null;
  is_verified: boolean;
}

function num(v: number | string | null | undefined): number {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
}

function profileOf(a: AccountRow): Record<string, unknown> {
  return {
    username: a.username,
    fullName: a.full_name,
    avatarUrl: a.avatar_url,
    bio: a.bio,
    website: a.website || a.external_url || "",
    postsCount: num(a.posts_count),
    followers: num(a.followers),
    following: num(a.following),
    isVerified: !!a.is_verified,
    category: a.category,
  };
}

function mediaPayload(rows: MediaRow[]): Record<string, unknown>[] {
  return rows.map((m) => ({
    id: m.code || m.id,
    code: m.code || m.id,
    caption: m.caption,
    thumbnail: m.thumbnail_url,
    videoUrl: m.video_url,
    likes: num(m.likes),
    comments: num(m.comments),
    shares: num(m.shares),
    reposts: num(m.reposts),
    views: num(m.views),
    takenAt: m.taken_at,
  }));
}

async function fetchAccountPayload(a: AccountRow): Promise<Record<string, unknown>> {
  const { data, error } = await serviceClient()
    .from("ig_media")
    .select(
      "id, code, caption, thumbnail_url, video_url, likes, comments, shares, reposts, views, taken_at",
    )
    .eq("account_id", a.id)
    .order("taken_at", { ascending: false })
    .order("sort_order", { ascending: true })
    .limit(60);
  if (error) throw new HttpError(503, "Content unavailable.", "content_error");
  const rows = (data ?? []) as MediaRow[];
  return {
    profile: profileOf(a),
    posts: mediaPayload(rows.filter((r) => !r.video_url)),
    reels: mediaPayload(rows.filter((r) => !!r.video_url)),
    highlights: [],
  };
}

async function handleInstagramScraper(req: Request): Promise<Response> {
  const session = await requireSession(req);
  const ip = clientIp(req);
  const keyId = Number(session.key_id);
  const fp = String(session.fingerprint ?? "");

  await enforceRateLimit(req, "SCRAPER", 60, 600, ip, String(keyId));
  await enforceRateLimit(req, "SCRAPER_KEY", 120, 600, null, String(keyId));

  const body = await parseJsonBody(req, 2_000_000);
  const meta = body.discover ? "discover" : String(body.username ?? "").slice(0, 80);
  let status = 200;
  let payload: Record<string, unknown>;

  try {
    if (body.discover) {
      // Discover feed: every account marked for discovery, same shape per account
      // as the single-profile response so the bundle's feed cache builds normally.
      const { data, error } = await serviceClient()
        .from("ig_accounts")
        .select("*")
        .eq("is_discover", true)
        .order("sort_order", { ascending: true })
        .order("username", { ascending: true })
        .limit(30);
      if (error) throw new Error(error.message);
      const accounts: Record<string, unknown>[] = [];
      for (const a of (data ?? []) as AccountRow[]) {
        accounts.push(await fetchAccountPayload(a));
      }
      payload = { accounts };
    } else {
      const username = String(body.username ?? "").trim().replace(/^@/, "").toLowerCase();
      if (!username) throw new HttpError(400, "Username is required.", "invalid_request");
      const { data: found, error } = await serviceClient()
        .from("ig_accounts")
        .select("*")
        .ilike("username", username)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!found) {
        status = 404;
        payload = { ok: false, error: "Account not found", code: "not_found" };
      } else {
        payload = await fetchAccountPayload(found as AccountRow);
      }
    }
  } catch (e) {
    await serviceClient().rpc("log_app_usage", {
      p_key_id: keyId, p_action: "SCRAPER", p_path: "/api/instagram-scraper",
      p_device_fp: fp, p_ip: ip, p_status: 502, p_meta: redact(String(e)),
    });
    if (e instanceof HttpError) throw e;
    throw new HttpError(503, "Content service unavailable.", "content_error");
  }

  await serviceClient().rpc("log_app_usage", {
    p_key_id: keyId,
    p_action: "SCRAPER",
    p_path: "/api/instagram-scraper",
    p_device_fp: fp,
    p_ip: ip,
    p_status: status,
    p_meta: redact(meta),
  });
  return jsonResponse(req, status, payload);
}

async function handleImageProxy(req: Request): Promise<Response> {
  // Kept for older cached bundles; manual-content image URLs are used directly.
  const session = await requireSession(req);
  await enforceRateLimit(req, "IMG_PROXY", 120, 600, clientIp(req), String(session.key_id));
  const url = safeImageUrl(new URL(req.url).searchParams.get("url"));
  let upstream: Response;
  try {
    upstream = await fetch(url.toString(), {
      redirect: "manual",
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new HttpError(502, "Image fetch failed.", "upstream_error");
  }
  if (!upstream.ok || !(upstream.headers.get("content-type") ?? "").toLowerCase().startsWith("image/")) {
    throw new HttpError(502, "Image not available.", "upstream_error");
  }
  const buf = await upstream.arrayBuffer();
  if (buf.byteLength > 5_000_000) throw new HttpError(413, "Image too large.");
  return new Response(buf, {
    status: 200,
    headers: {
      "Content-Type": upstream.headers.get("content-type") ?? "image/webp",
      "Cache-Control": "public, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    },
  });
}

// Explicit disposition for legacy captured-SPA endpoints (never fake responses).
function handleLegacy(req: Request, route: string): Response | null {
  switch (route) {
    case "/telegram":
      return new Response(null, {
        status: 204,
        headers: { "Cache-Control": "no-store", ...corsHeaders(req) },
      });
    case "/tg-get-key":
      throw new HttpError(403, "Automatic key delivery is disabled.", "disabled");
    case "/register-payment-contact":
      throw new HttpError(501, "Payment contact registration is not enabled in this deployment.", "disabled");
    case "/admin-logs":
      throw new HttpError(410, "Use the authenticated Admin Panel (admin-api/logs).", "removed");
    case "/upload-media":
      throw new HttpError(501, "Media upload is not enabled in this deployment.", "disabled");
    default:
      return null;
  }
}

Deno.serve(async (req: Request) => {
  try {
    verifyOrigin(req);
    if (req.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(req) });
    }
    const route = routeOf(req);
    if (route === "/app-config" && req.method === "GET") return await handleAppConfig(req);
    if (route === "/check-key-status" && req.method === "POST") return await handleCheckKeyStatus(req);
    if (route === "/key-status" && req.method === "POST") return await handleKeyStatus(req);
    if (route === "/logout-device" && req.method === "POST") return await handleLogoutDevice(req);
    if (route === "/app-logout" && req.method === "POST") return await handleAppLogout(req);
    if (route === "/instagram-scraper" && req.method === "POST") return await handleInstagramScraper(req);
    if (route === "/ig-image-proxy" && req.method === "GET") return await handleImageProxy(req);
    const legacy = handleLegacy(req, route);
    if (legacy) return legacy;
    throw new HttpError(404, "Unknown endpoint.", "not_found");
  } catch (err) {
    return errorResponse(req, err);
  }
});
