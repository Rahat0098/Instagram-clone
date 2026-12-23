// ReelLens Gateway — Customer API Edge Function (License Key + Device Binding)
// Deploy: supabase functions deploy app-api --no-verify-jwt (see supabase/config.toml; auth uses opaque session cookie/X-App-Session)
import {
  clearSessionCookie,
  clientIp,
  corsHeaders,
  env,
  errorResponse,
  HttpError,
  jsonResponse,
  normalizeKey,
  parseJsonBody,
  redact,
  routeOf,
  safeImageUrl,
  safeUpstreamBase,
  SECURITY_HEADERS,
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

function upstreamUrl(base: URL): URL {
  const u = new URL(base.toString().replace(/\/+$/, ""));
  if (u.pathname.endsWith("/instagram-scraper")) return u;
  if (u.pathname.endsWith("/api")) {
    u.pathname += "/instagram-scraper";
  } else {
    u.pathname += "/api/instagram-scraper";
  }
  return u;
}

async function handleInstagramScraper(req: Request): Promise<Response> {
  const session = await requireSession(req);
  const ip = clientIp(req);
  const keyId = Number(session.key_id);
  const fp = String(session.fingerprint ?? "");
  const cfg = await getPublicSettings();
  if (cfg.api_mode !== "live") {
    await serviceClient().rpc("log_app_usage", {
      p_key_id: keyId, p_action: "SCRAPER", p_path: "/api/instagram-scraper",
      p_device_fp: fp, p_ip: ip, p_status: 503, p_meta: "api_not_configured",
    });
    throw new HttpError(503, "Scraper API is not configured. Set it in Admin → API & Settings.", "api_not_configured");
  }

  await enforceRateLimit(req, "SCRAPER", 60, 600, ip, String(keyId));
  await enforceRateLimit(req, "SCRAPER_KEY", 120, 600, null, String(keyId));

  const upstreamKey = env("SCRAP_API_KEY");
  const upstreamBase = safeUpstreamBase(env("SCRAP_API_BASE"));
  const upstreamFp = Deno.env.get("SCRAP_DEVICE_FP")?.trim() || fp;

  const body = await parseJsonBody(req, 2_000_000);
  // Strip customer credentials; upstream only ever receives the operator key.
  delete body.key;
  delete body.access_key;
  delete body.device_fp;
  delete body.deviceFingerprint;
  const meta = body.discover ? "discover" : String(body.username ?? "").slice(0, 80);

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "x-access-key": upstreamKey,
    "Authorization": `Bearer ${upstreamKey}`,
    "x-device-fp": upstreamFp,
  };
  const trace = req.headers.get("x-trace-id");
  if (trace && /^[A-Za-z0-9._-]{1,64}$/.test(trace)) headers["x-trace-id"] = trace;

  let upstream: Response;
  try {
    upstream = await fetch(upstreamUrl(upstreamBase), {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      redirect: "manual", // SSRF: never follow upstream redirects
      signal: AbortSignal.timeout(50_000),
    });
  } catch (e) {
    await serviceClient().rpc("log_app_usage", {
      p_key_id: keyId, p_action: "SCRAPER", p_path: "/api/instagram-scraper",
      p_device_fp: fp, p_ip: ip, p_status: 502, p_meta: redact(String(e)),
    });
    throw new HttpError(502, "Scraper API request failed.", "upstream_error");
  }

  const raw = await upstream.arrayBuffer();
  if (raw.byteLength > 4_000_000) {
    throw new HttpError(502, "Upstream response too large.", "upstream_too_large");
  }
  const contentType = (upstream.headers.get("content-type") ?? "application/json").slice(0, 120);
  await serviceClient().rpc("log_app_usage", {
    p_key_id: keyId,
    p_action: "SCRAPER",
    p_path: "/api/instagram-scraper",
    p_device_fp: fp,
    p_ip: ip,
    p_status: upstream.status,
    p_meta: redact(meta),
  });
  const pass: Record<string, string> = {};
  for (const h of ["x-cache", "x-cache-age", "x-duration-ms", "x-trace-id"]) {
    const v = upstream.headers.get(h);
    if (v && /^[A-Za-z0-9._: -]{1,120}$/.test(v)) pass[h] = v;
  }
  return new Response(raw, {
    status: upstream.status,
    headers: {
      "Content-Type": contentType,
      ...SECURITY_HEADERS,
      ...pass,
      ...corsHeaders(req),
    },
  });
}

async function handleImageProxy(req: Request): Promise<Response> {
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
