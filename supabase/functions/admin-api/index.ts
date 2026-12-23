// ReelLens Gateway — Admin API Edge Function (Supabase Auth Email+Password, MFA-ready)
// Deploy: supabase functions deploy admin-api (JWT verification ON)
import {
  clientIp,
  corsHeaders,
  env,
  errorResponse,
  HttpError,
  jsonResponse,
  parseJsonBody,
  redact,
  routeOf,
  safeUpstreamBase,
  verifyOrigin,
} from "../_shared/mod.ts";
import {
  enforceRateLimit,
  requireAdmin,
  requireSuperadmin,
  serviceClient,
  userClient,
  type AdminIdentity,
} from "../_shared/supabase.ts";

const PUBLIC_SETTINGS = new Set([
  "brand_name",
  "brand_tagline",
  "telegram_support",
  "logo_url",
  "api_mode",
]);

function uuidOrNull(raw: unknown): string | null {
  const s = String(raw ?? "").trim();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s) ? s : null;
}

function bigintId(raw: string): number {
  if (!/^\d{1,18}$/.test(raw)) throw new HttpError(404, "Resource not found.");
  return Number(raw);
}

function str(raw: unknown, max: number): string {
  return String(raw ?? "").trim().slice(0, max);
}

function normalizeTelegram(raw: unknown): string {
  const s = str(raw, 255);
  if (!s) return "";
  if (/^https?:\/\/(t\.me\/)?/i.test(s)) return s;
  if (/^t\.me\//i.test(s)) return "https://" + s;
  if (/^@?[A-Za-z0-9_]{4,}$/.test(s)) return "https://t.me/" + s.replace(/^@/, "");
  throw new HttpError(400, "Invalid Telegram handle or URL.");
}

function dateOrNull(raw: unknown): string | null {
  const s = str(raw, 40);
  if (!s) return null;
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) throw new HttpError(400, "Invalid expiry date.");
  return d.toISOString();
}

async function rpc<T = unknown>(
  admin: AdminIdentity,
  fn: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  const { data, error } = await userClient(admin.token).rpc(fn, args);
  if (error) {
    if (error.code === "42501") throw new HttpError(403, error.message);
    throw new HttpError(400, error.message);
  }
  return data as T;
}

// ------------------------------------------------------------- auth / me
async function handleMe(req: Request, admin: AdminIdentity): Promise<Response> {
  return jsonResponse(req, 200, {
    ok: true,
    user_id: admin.userId,
    email: admin.email,
    role: admin.role,
    auth_mode: "supabase_auth",
  });
}

async function handleLogout(req: Request, admin: AdminIdentity): Promise<Response> {
  // Revokes the current Supabase Auth session server-side.
  const { error } = await serviceClient().auth.admin.signOut(admin.token);
  if (error) throw new HttpError(500, "Could not revoke admin session.");
  return jsonResponse(req, 200, { ok: true });
}

async function handleLogoutAll(req: Request, admin: AdminIdentity): Promise<Response> {
  const { error } = await serviceClient().auth.admin.signOut(admin.userId, "globally");
  if (error) throw new HttpError(500, "Could not revoke all admin sessions.");
  return jsonResponse(req, 200, { ok: true });
}

async function handleChangePassword(req: Request, admin: AdminIdentity): Promise<Response> {
  const body = await parseJsonBody(req, 8_000);
  const next = str(body.new_password, 200);
  if (next.length < 8) throw new HttpError(400, "New password must be at least 8 characters.");
  const client = userClient(admin.token);
  const { error } = await client.auth.updateUser({ password: next });
  if (error) throw new HttpError(400, error.message);
  return jsonResponse(req, 200, { ok: true });
}

// ----------------------------------------------------------- role delegation
async function handleRoles(req: Request, admin: AdminIdentity): Promise<Response> {
  const data = await rpc(admin, "admin_list_roles");
  return jsonResponse(req, 200, { roles: data });
}

async function handleInvite(req: Request): Promise<Response> {
  const admin = await requireSuperadmin(req);
  const body = await parseJsonBody(req, 8_000);
  const email = str(body.email, 254).toLowerCase();
  const role = str(body.role || "admin", 20);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "Valid email required.");
  if (!["admin", "superadmin"].includes(role)) throw new HttpError(400, "Invalid role.");

  const svc = serviceClient();
  const { data: created, error: inviteErr } = await svc.auth.admin.inviteUserByEmail(email, {
    redirectTo: new URL("/admin.html", env("ALLOWED_ORIGIN").split(",")[0]).toString(),
  });
  if (inviteErr || !created.user) throw new HttpError(400, inviteErr?.message ?? "Invite failed.");
  await rpc(admin, "grant_admin_role", { p_user_id: created.user.id, p_role: role });
  return jsonResponse(req, 201, { ok: true, user_id: created.user.id, role });
}

async function handleGrantRole(req: Request, admin: AdminIdentity): Promise<Response> {
  const body = await parseJsonBody(req, 8_000);
  const userId = uuidOrNull(body.user_id);
  const role = str(body.role || "admin", 20);
  if (!userId) throw new HttpError(400, "Valid user_id required.");
  const data = await rpc(admin, "grant_admin_role", { p_user_id: userId, p_role: role });
  return jsonResponse(req, 200, { ok: true, role: data });
}

async function handleRevokeRole(req: Request, admin: AdminIdentity, tail: string): Promise<Response> {
  const userId = uuidOrNull(tail);
  if (!userId) throw new HttpError(400, "Valid user_id required.");
  const removed = await rpc(admin, "revoke_admin_role", { p_user_id: userId });
  return jsonResponse(req, 200, { ok: true, removed });
}

// --------------------------------------------------------------- overview
function maskedKey(hint: unknown): string {
  return hint ? `••••-••••-${String(hint)}` : "—";
}

async function handleOverview(req: Request, admin: AdminIdentity): Promise<Response> {
  const data = await rpc<Record<string, unknown>>(admin, "admin_overview");
  // Normalize Phase 1 SQL overview field names for the existing admin UI.
  const topKeys = Array.isArray(data.top_keys)
    ? data.top_keys.map((k: Record<string, unknown>) => ({
        ...k,
        key_value: maskedKey(k.key_hint),
        requests_count: k.requests ?? 0,
        devices_count: 0,
        last_request_at: null,
      }))
    : [];
  const recentLogs = Array.isArray(data.recent_logs)
    ? data.recent_logs.map((l: Record<string, unknown>) => ({
        ...l,
        key_value: maskedKey(l.key_hint),
      }))
    : [];
  return jsonResponse(req, 200, { ...data, top_keys: topKeys, recent_logs: recentLogs });
}

// ----------------------------------------------------------------- users
async function userCounts(client: ReturnType<typeof userClient>): Promise<Map<string, { keys_count: number; devices_count: number }>> {
  const { data: keys } = await client.from("access_keys").select("id, user_id");
  const { data: devices } = await client.from("devices").select("key_id");
  const keyIds = new Set((keys ?? []).map((k: { id: number }) => k.id));
  const map = new Map<string, { keys_count: number; devices_count: number }>();
  for (const k of (keys ?? []) as Array<{ id: number; user_id: string | null }>) {
    if (!k.user_id) continue;
    const e = map.get(k.user_id) ?? { keys_count: 0, devices_count: 0 };
    e.keys_count += 1;
    map.set(k.user_id, e);
  }
  for (const d of (devices ?? []) as Array<{ key_id: number }>) {
    if (!keyIds.has(d.key_id)) continue;
    const owner = (keys ?? []).find((k: { id: number }) => k.id === d.key_id) as { user_id: string | null } | undefined;
    if (!owner?.user_id) continue;
    const e = map.get(owner.user_id) ?? { keys_count: 0, devices_count: 0 };
    e.devices_count += 1;
    map.set(owner.user_id, e);
  }
  return map;
}

async function handleUsers(req: Request, admin: AdminIdentity, tail: string): Promise<Response> {
  const client = userClient(admin.token);
  if (req.method === "GET" && !tail) {
    const counts = await userCounts(client);
    const { data, error } = await client.from("profiles")
      .select("id, name, telegram, email, phone, notes, status, created_at")
      .order("created_at", { ascending: false }).limit(500);
    if (error) throw new HttpError(400, error.message);
    const users = (data ?? []).map((u) => ({ ...u, ...(counts.get(u.id) ?? { keys_count: 0, devices_count: 0 }) }));
    return jsonResponse(req, 200, { users });
  }
  if (req.method === "POST" && !tail) {
    const body = await parseJsonBody(req, 8_000);
    const name = str(body.name, 120);
    if (!name) throw new HttpError(400, "User name is required.");
    const status = body.status === "disabled" ? "disabled" : "active";
    const { data, error } = await client.from("profiles").insert({
      name,
      telegram: normalizeTelegram(body.telegram),
      email: str(body.email, 180),
      phone: str(body.phone, 80),
      notes: str(body.notes, 1000),
      status,
    }).select().single();
    if (error) throw new HttpError(400, error.message);
    return jsonResponse(req, 201, { ok: true, user: data });
  }
  const id = uuidOrNull(tail);
  if (!id) throw new HttpError(404, "User not found.");
  if (req.method === "PATCH" || req.method === "PUT") {
    const body = await parseJsonBody(req, 8_000);
    const patch: Record<string, unknown> = {};
    if (body.name !== undefined) patch.name = str(body.name, 120);
    if (body.telegram !== undefined) patch.telegram = normalizeTelegram(body.telegram);
    if (body.email !== undefined) patch.email = str(body.email, 180);
    if (body.phone !== undefined) patch.phone = str(body.phone, 80);
    if (body.notes !== undefined) patch.notes = str(body.notes, 1000);
    if (body.status !== undefined) patch.status = body.status === "disabled" ? "disabled" : "active";
    const { data, error } = await client.from("profiles").update(patch).eq("id", id).select().single();
    if (error) throw new HttpError(400, error.message);
    return jsonResponse(req, 200, { ok: true, user: data });
  }
  if (req.method === "DELETE") {
    const { error } = await client.from("profiles").delete().eq("id", id);
    if (error) throw new HttpError(400, error.message);
    return jsonResponse(req, 200, { ok: true });
  }
  throw new HttpError(405, "Method not allowed.");
}

// ----------------------------------------------------------------- keys
async function handleKeys(req: Request, admin: AdminIdentity, tail: string): Promise<Response> {
  const client = userClient(admin.token);
  if (req.method === "GET" && !tail) {
    const filter = new URL(req.url).searchParams.get("user_id");
    const userId = uuidOrNull(filter);
    let q = client.from("access_keys").select(
      "id, key_hint, user_id, label, status, max_devices, expires_at, notes, created_at, updated_at, profiles(name, telegram)",
    );
    if (userId) q = q.eq("user_id", userId);
    const { data, error } = await q.order("id", { ascending: false }).limit(500);
    if (error) throw new HttpError(400, error.message);
    const keys = (data ?? []).map((row) => {
      const p = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
      return {
        ...row,
        key_value: `••••-••••-${row.key_hint}`,
        user_name: p?.name ?? "",
        user_telegram: p?.telegram ?? "",
        profiles: undefined,
      };
    });
    return jsonResponse(req, 200, { keys });
  }
  if (req.method === "POST" && !tail) {
    const body = await parseJsonBody(req, 8_000);
    const created = await rpc<Record<string, unknown>>(admin, "admin_create_access_key", {
      p_raw_key: str(body.key, 40) || null,
      p_user_id: uuidOrNull(body.user_id),
      p_label: str(body.label, 120),
      p_status: "active",
      p_max_devices: Math.max(1, Math.min(100, Number(body.max_devices) || 1)),
      p_expires_at: dateOrNull(body.expires_at),
      p_notes: str(body.notes, 1000),
    });
    // Plaintext key is returned ONCE here; never persisted, never logged.
    return jsonResponse(req, 201, {
      ok: true,
      generated_key: created.key,
      key: {
        id: created.id,
        key_hint: created.key_hint,
        key_value: `••••-••••-${created.key_hint}`,
        user_id: created.user_id,
        label: created.label,
        status: created.status,
        max_devices: created.max_devices,
        expires_at: created.expires_at,
      },
    });
  }
  if (tail.endsWith("/reset-devices") && req.method === "POST") {
    const keyId = bigintId(tail.slice(0, -"/reset-devices".length));
    const res = await rpc(admin, "admin_reset_key_devices", { p_key_id: keyId });
    return jsonResponse(req, 200, { ok: true, ...(res as object) });
  }
  const keyId = bigintId(tail);
  if (req.method === "PATCH" || req.method === "PUT") {
    const body = await parseJsonBody(req, 8_000);
    const patch: Record<string, unknown> = {};
    if (body.user_id !== undefined) patch.user_id = uuidOrNull(body.user_id);
    if (body.label !== undefined) patch.label = str(body.label, 120);
    if (body.status !== undefined) {
      if (!["active", "paused", "revoked"].includes(String(body.status))) {
        throw new HttpError(400, "Invalid key status.");
      }
      patch.status = body.status;
    }
    if (body.max_devices !== undefined) {
      patch.max_devices = Math.max(1, Math.min(100, Number(body.max_devices) || 1));
    }
    if (body.expires_at !== undefined) patch.expires_at = dateOrNull(body.expires_at);
    if (body.notes !== undefined) patch.notes = str(body.notes, 1000);
    const { data, error } = await client.from("access_keys").update(patch).eq("id", keyId).select().single();
    if (error) throw new HttpError(400, error.message);
    return jsonResponse(req, 200, { ok: true, key: { ...data, key_value: `••••-••••-${data.key_hint}` } });
  }
  if (req.method === "DELETE") {
    const { error } = await client.from("access_keys").delete().eq("id", keyId);
    if (error) throw new HttpError(400, error.message);
    return jsonResponse(req, 200, { ok: true });
  }
  throw new HttpError(405, "Method not allowed.");
}

// --------------------------------------------------------------- devices
async function handleDevices(req: Request, admin: AdminIdentity, tail: string): Promise<Response> {
  const client = userClient(admin.token);
  if (req.method === "GET" && !tail) {
    const { data, error } = await client.from("devices")
      .select("id, key_id, fingerprint, label, user_agent, last_ip, first_seen, last_seen, access_keys(key_hint, label, profiles(name))")
      .order("last_seen", { ascending: false }).limit(500);
    if (error) throw new HttpError(400, error.message);
    const devices = (data ?? []).map((d: Record<string, unknown>) => {
      const k = Array.isArray(d.access_keys) ? d.access_keys[0] : d.access_keys;
      const key = k as Record<string, unknown> | undefined;
      const p = Array.isArray(key?.profiles) ? key?.profiles[0] : key?.profiles;
      return {
        ...d,
        key_value: maskedKey(key?.key_hint),
        key_label: key?.label ?? "",
        user_name: (p as Record<string, unknown> | undefined)?.name ?? "Unassigned",
        access_keys: undefined,
      };
    });
    return jsonResponse(req, 200, { devices });
  }
  const id = bigintId(tail);
  if (req.method === "DELETE") {
    const { error } = await client.from("devices").delete().eq("id", id);
    if (error) throw new HttpError(400, error.message);
    return jsonResponse(req, 200, { ok: true });
  }
  throw new HttpError(405, "Method not allowed.");
}

// ------------------------------------------------------------------ logs
async function handleLogs(req: Request, admin: AdminIdentity): Promise<Response> {
  const params = new URL(req.url).searchParams;
  const limit = Math.max(1, Math.min(300, Number(params.get("limit")) || 100));
  const keyId = /^\d{1,18}$/.test(params.get("key_id") ?? "") ? Number(params.get("key_id")) : null;
  const action = str(params.get("action"), 60);
  let q = userClient(admin.token).from("usage_logs").select(
    "id, key_id, key_hint, user_id, action, path, device_fp, ip, status, meta, created_at",
  );
  if (keyId !== null) q = q.eq("key_id", keyId);
  if (action) q = q.eq("action", action);
  const { data, error } = await q.order("id", { ascending: false }).limit(limit);
  if (error) throw new HttpError(400, error.message);
  const logs = (data ?? []).map((l: Record<string, unknown>) => ({
    ...l,
    key_value: maskedKey(l.key_hint),
    user_name: "",
  }));
  return jsonResponse(req, 200, {
    logs,
    total: (data ?? []).length,
    limit,
  });
}

// -------------------------------------------------------------- settings
async function settingsPayload(admin: AdminIdentity): Promise<Record<string, unknown>> {
  const { data, error } = await userClient(admin.token).from("app_settings")
    .select("key, value").eq("is_secret", false);
  if (error) throw new HttpError(400, error.message);
  const map: Record<string, string> = {};
  for (const row of (data ?? []) as Array<{ key: string; value: string }>) map[row.key] = row.value;
  return {
    brand_name: map.brand_name || "ReelLens",
    brand_tagline: map.brand_tagline || "",
    telegram_support: map.telegram_support || "",
    logo_url: map.logo_url || "/brand-logo.svg",
    api_mode: map.api_mode || "live",
    scrap_api_base: Deno.env.get("SCRAP_API_BASE") ?? "",
    scrap_api_base_set: !!Deno.env.get("SCRAP_API_BASE"),
    scrap_api_key_set: !!Deno.env.get("SCRAP_API_KEY"),
    scrap_device_fp: Deno.env.get("SCRAP_DEVICE_FP") ?? "",
    scrap_device_fp_set: !!Deno.env.get("SCRAP_DEVICE_FP"),
    upstream_credentials_location: "supabase_edge_secrets",
    admin_auth_mode: "supabase_auth",
    default_password: false,
  };
}

async function handleSettings(req: Request, admin: AdminIdentity): Promise<Response> {
  if (req.method === "GET") {
    return jsonResponse(req, 200, await settingsPayload(admin));
  }
  if (req.method === "PUT" || req.method === "PATCH") {
    const body = await parseJsonBody(req, 8_000);
    const allowed: Record<string, (v: unknown) => string> = {
      brand_name: (v) => str(v, 60) || "ReelLens",
      brand_tagline: (v) => str(v, 140),
      telegram_support: (v) => normalizeTelegram(v),
      logo_url: (v) => {
        const s = str(v, 500) || "/brand-logo.svg";
        if (!(s.startsWith("https://") || s.startsWith("/") || s.startsWith("data:image/"))) {
          throw new HttpError(400, "Logo URL must be an https URL, /path or data:image/.");
        }
        return s;
      },
      api_mode: (v) => {
        const mode = String(v ?? "").trim();
        if (mode !== "live" && mode !== "disabled") {
          throw new HttpError(400, "api_mode must be live or disabled.");
        }
        return mode;
      },
    };
    for (const [key, normalize] of Object.entries(allowed)) {
      if (body[key] !== undefined) {
        await rpc(admin, "admin_set_setting", { p_key: key, p_value: normalize(body[key]) });
      }
    }
    return jsonResponse(req, 200, await settingsPayload(admin));
  }
  throw new HttpError(405, "Method not allowed.");
}

// ------------------------------------------------------- content (manual)
// Manual content editor backing store: ig_accounts + ig_media. The customer
// app reads these via app-api; no upstream scraper API is involved.

function normalizedUsername(raw: unknown): string {
  const s = str(raw, 60).replace(/^@+/, "").toLowerCase();
  if (!/^[a-z0-9._]{1,30}$/.test(s)) {
    throw new HttpError(400, "Username must be 1-30 chars: letters, digits, dot or underscore.");
  }
  return s;
}

function safeUrl(raw: unknown, max: number): string {
  const s = str(raw, max);
  if (!s) return "";
  if (!(s.startsWith("https://") || s.startsWith("/") || s.startsWith("data:image/"))) {
    throw new HttpError(400, "Image URLs must be https:// links, /paths or data:image/.");
  }
  return s;
}

function nonNegative(v: unknown): number {
  const n = Math.floor(Number(v ?? 0));
  return Number.isFinite(n) && n > 0 ? Math.min(n, 9_999_999_999) : 0;
}

interface MediaInput {
  kind: "post" | "reel";
  code: string;
  caption: string;
  thumbnail_url: string;
  video_url: string;
  likes: number;
  comments: number;
  shares: number;
  reposts: number;
  views: number;
  taken_at: string;
  sort_order: number;
}

function parseMediaList(raw: unknown, max: number): MediaInput[] {
  if (!Array.isArray(raw)) return [];
  if (raw.length > max) throw new HttpError(413, "Too many media items.");
  return raw.map((item, i) => {
    const m = (item ?? {}) as Record<string, unknown>;
    const kind = m.kind === "reel" ? "reel" : "post";
    const thumbnail = safeUrl(m.thumbnail_url ?? m.thumbnail, 100_000);
    if (!thumbnail) throw new HttpError(400, `Media item ${i + 1}: thumbnail image URL is required.`);
    const videoUrl = safeUrl(m.video_url, 100_000);
    if (kind === "reel" && !videoUrl) {
      throw new HttpError(400, `Reel ${i + 1}: video URL is required.`);
    }
    const taken = str(m.taken_at, 40);
    const takenDate = taken ? new Date(taken) : new Date();
    return {
      kind,
      code: str(m.code, 60),
      caption: str(m.caption, 2_200),
      thumbnail_url: thumbnail,
      video_url: videoUrl,
      likes: nonNegative(m.likes),
      comments: nonNegative(m.comments),
      shares: nonNegative(m.shares),
      reposts: nonNegative(m.reposts),
      views: nonNegative(m.views),
      taken_at: Number.isNaN(takenDate.getTime()) ? new Date().toISOString() : takenDate.toISOString(),
      sort_order: nonNegative(m.sort_order),
    } as MediaInput;
  });
}

async function handleContent(req: Request, admin: AdminIdentity, tail: string): Promise<Response> {
  const client = userClient(admin.token);
  if (req.method === "GET" && !tail) {
    const { data, error } = await client
      .from("ig_accounts")
      .select("*")
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: false })
      .limit(200);
    if (error) throw new HttpError(400, error.message);
    return jsonResponse(req, 200, { accounts: data ?? [] });
  }
  if (req.method === "POST" && !tail) {
    const body = await parseJsonBody(req, 400_000);
    const username = normalizedUsername(body.username);
    const media = parseMediaList(body.media, 60);
    const { data: account, error } = await client.from("ig_accounts").insert({
      username,
      full_name: str(body.full_name, 120),
      bio: str(body.bio, 2000),
      avatar_url: safeUrl(body.avatar_url, 100_000),
      category: str(body.category, 120),
      website: str(body.website, 300),
      posts_count: nonNegative(body.posts_count),
      followers: nonNegative(body.followers),
      following: nonNegative(body.following),
      is_verified: !!body.is_verified,
      is_discover: body.is_discover === undefined ? true : !!body.is_discover,
      sort_order: nonNegative(body.sort_order),
    }).select().single();
    if (error) {
      throw new HttpError(400, error.code === "23505" ? "An account with this username already exists." : error.message);
    }
    if (media.length) {
      const { error: mediaErr } = await client.from("ig_media").insert(
        media.map((m) => ({ ...m, account_id: (account as { id: string }).id })),
      );
      if (mediaErr) throw new HttpError(400, mediaErr.message);
    }
    return jsonResponse(req, 201, { ok: true, account });
  }
  const id = uuidOrNull(tail);
  if (!id) throw new HttpError(404, "Account not found.");
  if (req.method === "PATCH" || req.method === "PUT") {
    const body = await parseJsonBody(req, 400_000);
    const { data: existing } = await client.from("ig_accounts").select("id").eq("id", id).maybeSingle();
    if (!existing) throw new HttpError(404, "Account not found.");
    const patch: Record<string, unknown> = {};
    if (body.username !== undefined) patch.username = normalizedUsername(body.username);
    if (body.full_name !== undefined) patch.full_name = str(body.full_name, 120);
    if (body.bio !== undefined) patch.bio = str(body.bio, 2000);
    if (body.avatar_url !== undefined) patch.avatar_url = safeUrl(body.avatar_url, 100_000);
    if (body.category !== undefined) patch.category = str(body.category, 120);
    if (body.website !== undefined) patch.website = str(body.website, 300);
    if (body.posts_count !== undefined) patch.posts_count = nonNegative(body.posts_count);
    if (body.followers !== undefined) patch.followers = nonNegative(body.followers);
    if (body.following !== undefined) patch.following = nonNegative(body.following);
    if (body.is_verified !== undefined) patch.is_verified = !!body.is_verified;
    if (body.is_discover !== undefined) patch.is_discover = !!body.is_discover;
    if (body.sort_order !== undefined) patch.sort_order = nonNegative(body.sort_order);
    if (Object.keys(patch).length) {
      const { error } = await client.from("ig_accounts").update(patch).eq("id", id);
      if (error) {
        throw new HttpError(400, error.code === "23505" ? "An account with this username already exists." : error.message);
      }
    }
    if (Array.isArray(body.media)) {
      // Replace-with semantics: the editor always saves the full media list.
      const { error: delErr } = await client.from("ig_media").delete().eq("account_id", id);
      if (delErr) throw new HttpError(400, delErr.message);
      const media = parseMediaList(body.media, 60);
      if (media.length) {
        const { error: mediaErr } = await client.from("ig_media").insert(
          media.map((m) => ({ ...m, account_id: id })),
        );
        if (mediaErr) throw new HttpError(400, mediaErr.message);
      }
    }
    const { data: account, error: readErr } = await client.from("ig_accounts").select("*").eq("id", id).maybeSingle();
    if (readErr) throw new HttpError(400, readErr.message);
    return jsonResponse(req, 200, { ok: true, account });
  }
  if (req.method === "DELETE") {
    const { error } = await client.from("ig_accounts").delete().eq("id", id);
    if (error) throw new HttpError(400, error.message);
    return jsonResponse(req, 200, { ok: true });
  }
  throw new HttpError(405, "Method not allowed.");
}

// --------------------------------------------------------------- api test
async function handleApiTest(req: Request, admin: AdminIdentity): Promise<Response> {
  await requireSuperadmin(req);
  const body = await parseJsonBody(req, 8_000);
  const raw = str(body.scrap_api_base || Deno.env.get("SCRAP_API_BASE"), 500).replace(/\/+$/, "");
  if (!raw) throw new HttpError(400, "Enter a configured upstream API base URL first.");
  const base = safeUpstreamBase(raw);
  const started = Date.now();
  try {
    const res = await fetch(base.toString(), {
      method: "GET",
      redirect: "manual",
      headers: { "User-Agent": "ReelLens-Admin/1.0" },
      signal: AbortSignal.timeout(10_000),
    });
    const preview = redact((await res.text()).slice(0, 400));
    return jsonResponse(req, 200, {
      ok: true,
      reachable: true,
      status: res.status,
      preview,
      ms: Date.now() - started,
    });
  } catch (e) {
    return jsonResponse(req, 200, {
      ok: false,
      reachable: false,
      error: redact(String(e)),
      ms: Date.now() - started,
    });
  }
}

Deno.serve(async (req: Request) => {
  try {
    verifyOrigin(req);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(req) });
    const route = routeOf(req);
    await enforceRateLimit(req, "ADMIN_API", 120, 60, clientIp(req));
    if (route === "/login" || route === "/signup") {
      throw new HttpError(410, "Shared admin login removed. Use Supabase Auth Email+Password on /admin.html.", "removed");
    }
    const admin = await requireAdmin(req);
    if (route === "/me" && req.method === "GET") return await handleMe(req, admin);
    if (route === "/logout" && req.method === "POST") return await handleLogout(req, admin);
    if (route === "/logout-all" && req.method === "POST") return await handleLogoutAll(req, admin);
    if (route === "/password" && req.method === "POST") return await handleChangePassword(req, admin);
    if (route === "/roles" && req.method === "GET") return await handleRoles(req, admin);
    if (route === "/roles/grant" && req.method === "POST") return await handleGrantRole(req, admin);
    if (route.startsWith("/roles/revoke/") && req.method === "POST") {
      return await handleRevokeRole(req, admin, route.slice("/roles/revoke/".length));
    }
    if (route === "/invite" && req.method === "POST") return await handleInvite(req);
    if (route === "/overview" && req.method === "GET") return await handleOverview(req, admin);
    if (route === "/users" || route.startsWith("/users/")) {
      return await handleUsers(req, admin, route.slice("/users".length).replace(/^\//, ""));
    }
    if (route === "/keys" || route.startsWith("/keys/")) {
      return await handleKeys(req, admin, route.slice("/keys".length).replace(/^\//, ""));
    }
    if (route === "/devices" || route.startsWith("/devices/")) {
      return await handleDevices(req, admin, route.slice("/devices".length).replace(/^\//, ""));
    }
    if (route === "/content" || route.startsWith("/content/")) {
      return await handleContent(req, admin, route.slice("/content".length).replace(/^\//, ""));
    }
    if (route === "/logs" && req.method === "GET") return await handleLogs(req, admin);
    if (route === "/settings") return await handleSettings(req, admin);
    if (route === "/api-test" && req.method === "POST") return await handleApiTest(req, admin);
    throw new HttpError(404, "Unknown admin endpoint.", "not_found");
  } catch (err) {
    return errorResponse(req, err);
  }
});
