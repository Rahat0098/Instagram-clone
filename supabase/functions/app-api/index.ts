import { createClient } from "npm:@supabase/supabase-js@2.49.8";

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { autoRefreshToken: false, persistSession: false } },
);

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Client-Info, Apikey, X-Admin-Token",
};
const jsonHeaders = { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" };
const encoder = new TextEncoder();
const ADMIN_TOKEN_HEADER = "x-admin-token";
const ADMIN_TOKEN_MAX_AGE_MS = 24 * 60 * 60 * 1000;

class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function response(data: unknown, status = 200, headers: HeadersInit = jsonHeaders): Response {
  return new Response(JSON.stringify(data), { status, headers });
}

function fail(error: unknown): Response {
  if (error instanceof ApiError) return response({ ok: false, error: error.message }, error.status);
  console.error("app-api error", error);
  return response({ ok: false, error: "Request could not be completed." }, 500);
}

async function jsonBody(req: Request): Promise<Record<string, unknown>> {
  try {
    const value = await req.json();
    if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error();
    return value as Record<string, unknown>;
  } catch {
    throw new ApiError(400, "Invalid request body.");
  }
}

function text(value: unknown, max = 1000): string {
  return String(value ?? "").trim().slice(0, max);
}

function normalizeKey(value: unknown): string {
  const raw = text(value).toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
  return raw.length === 12 ? `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8)}` : raw;
}

function validKey(value: string): boolean { return /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(value); }
function validFingerprint(value: string): boolean { return /^DX-[A-Z0-9]{8}$/.test(value); }
function validUuid(value: string): boolean { return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value); }

async function resolveUserId(value: unknown): Promise<string | null> {
  const userId = text(value, 80);
  if (!userId) return null;
  if (!validUuid(userId)) throw new ApiError(400, "Selected user is invalid.");
  const { data, error } = await supabase.from("reel_users").select("id").eq("id", userId).maybeSingle();
  if (error) throw error;
  if (!data) throw new ApiError(400, "Selected user was not found.");
  return userId;
}
function nowIso(): string { return new Date().toISOString(); }
function clientIp(req: Request): string { return text(req.headers.get("x-forwarded-for")?.split(",")[0] || "", 80); }
function userAgentHash(req: Request): Promise<string> { return sha256(text(req.headers.get("user-agent"), 500)); }
function telegramUrl(value: unknown): string {
  const raw = text(value, 255);
  if (!raw) return "";
  const candidate = /^https?:\/\//i.test(raw) ? raw : `https://t.me/${raw.replace(/^@/, "")}`;
  try {
    const url = new URL(candidate);
    if (!["t.me", "www.t.me", "telegram.me", "www.telegram.me"].includes(url.hostname.toLowerCase())) return "";
    return url.toString();
  } catch {
    return "";
  }
}

async function sha256(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return Array.from(new Uint8Array(digest)).map((part) => part.toString(16).padStart(2, "0")).join("");
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [salt, expected] = String(stored || "").split("$", 2);
  if (!salt || !expected) return false;
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: encoder.encode(salt), iterations: 120000, hash: "SHA-256" },
    key,
    256,
  );
  const actual = Array.from(new Uint8Array(bits)).map((part) => part.toString(16).padStart(2, "0")).join("");
  return actual === expected;
}

async function randomToken(): Promise<string> {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function setting(key: string, fallback = ""): Promise<string> {
  const { data, error } = await supabase.from("app_settings").select("setting_value").eq("setting_key", key).maybeSingle();
  if (error) throw error;
  return data?.setting_value ?? fallback;
}

async function setSetting(key: string, value: string): Promise<void> {
  const { error } = await supabase.from("app_settings").upsert({ setting_key: key, setting_value: value, updated_at: nowIso() });
  if (error) throw error;
}

async function logUsage(key: Record<string, unknown> | null, action: string, req: Request, status: number, meta = "", deviceFp = ""): Promise<void> {
  const { error } = await supabase.from("usage_logs").insert({
    key_id: key?.id ?? null,
    key_value: key?.key_value ?? "",
    user_id: key?.user_id ?? null,
    action,
    path: new URL(req.url).pathname,
    device_fp: (deviceFp || text(req.headers.get("x-device-fp"), 32)).toUpperCase(),
    ip: clientIp(req),
    status,
    meta: text(meta, 500),
  });
  if (error) console.error("usage log failed", error);
}

async function recordSecurity(kind: string, req: Request, subject = "", meta = ""): Promise<void> {
  const { error } = await supabase.from("security_events").insert({ kind, ip: clientIp(req), subject: text(subject, 200), meta: text(meta, 200) });
  if (error) console.error("security log failed", error);
}

async function getKey(keyValue: string): Promise<Record<string, unknown> | null> {
  const { data, error } = await supabase.from("access_keys").select("*").eq("key_value", keyValue).maybeSingle();
  if (error) throw error;
  return data;
}

function isExpired(key: Record<string, unknown>): boolean {
  return Boolean(key.expires_at && new Date(String(key.expires_at)).getTime() <= Date.now());
}

async function ownerIsActive(key: Record<string, unknown>): Promise<boolean> {
  if (!key.user_id) return true;
  const { data, error } = await supabase.from("reel_users").select("status").eq("id", key.user_id).maybeSingle();
  if (error) throw error;
  return !data || data.status === "active";
}

async function validateKey(keyValue: string, fingerprint: string): Promise<{ key: Record<string, unknown> | null; error?: { status: number; body: Record<string, unknown> } }> {
  if (!validKey(keyValue)) return { key: null, error: { status: 400, body: { valid: false, code: "invalid_key", error: "Please enter a valid access key." } } };
  if (!validFingerprint(fingerprint)) return { key: null, error: { status: 400, body: { valid: false, code: "invalid_device", error: "Device fingerprint is missing or invalid." } } };
  const key = await getKey(keyValue);
  if (!key) return { key: null, error: { status: 404, body: { valid: false, code: "invalid_key", error: "Invalid access key." } } };
  if (key.status !== "active") return { key, error: { status: 403, body: { valid: false, code: "deactivated", reason: key.status, error: "This access key is not active." } } };
  if (isExpired(key)) return { key, error: { status: 403, body: { valid: false, code: "expired", expires_at: key.expires_at, error: "This access key has expired." } } };
  if (!(await ownerIsActive(key))) return { key, error: { status: 403, body: { valid: false, code: "deactivated", reason: "user_disabled", error: "This user account has been disabled." } } };
  return { key };
}

async function bindDevice(key: Record<string, unknown>, fingerprint: string, req: Request): Promise<{ ok: boolean; limit: boolean }> {
  const { data: same, error: sameError } = await supabase.from("key_devices").select("id").eq("key_id", key.id).eq("fingerprint", fingerprint).maybeSingle();
  if (sameError) throw sameError;
  const seenAt = nowIso();
  if (same) {
    const { error } = await supabase.from("key_devices").update({ last_seen: seenAt, last_ip: clientIp(req), user_agent: text(req.headers.get("user-agent"), 500) }).eq("id", same.id);
    if (error) throw error;
    return { ok: true, limit: false };
  }
  const { count, error: countError } = await supabase.from("key_devices").select("id", { count: "exact", head: true }).eq("key_id", key.id);
  if (countError) throw countError;
  if ((count ?? 0) >= Number(key.max_devices || 1)) return { ok: false, limit: true };
  const { error } = await supabase.from("key_devices").insert({ key_id: key.id, fingerprint, label: text(req.headers.get("user-agent"), 80), user_agent: text(req.headers.get("user-agent"), 500), last_ip: clientIp(req), first_seen: seenAt, last_seen: seenAt });
  if (error) throw error;
  return { ok: true, limit: false };
}

async function registerKeyUser(key: Record<string, unknown>, req: Request): Promise<Record<string, unknown>> {
  const ip = clientIp(req);
  if (key.user_id) {
    const { data, error } = await supabase.from("reel_users").update({ last_ip: ip, updated_at: nowIso() }).eq("id", key.user_id).select("id").maybeSingle();
    if (error) throw error;
    if (data) return { ...key, user_id: data.id };
    return key;
  }

  const name = text(key.label, 120) || `User ${String(key.key_value).slice(-4)}`;
  const { data: created, error: createError } = await supabase.from("reel_users").insert({
    name,
    account_key_id: key.id,
    last_ip: ip,
    notes: "Automatically registered from first access-key login.",
  }).select("id").maybeSingle();

  if (createError && createError.code !== "23505") throw createError;
  const userId = created?.id;
  if (userId) {
    const { data: linked, error: linkError } = await supabase.from("access_keys").update({ user_id: userId, updated_at: nowIso() }).eq("id", key.id).is("user_id", null).select("*").maybeSingle();
    if (linkError) throw linkError;
    if (linked) return linked;
  }

  const { data: existingUser, error: existingUserError } = await supabase.from("reel_users").select("id").eq("account_key_id", key.id).maybeSingle();
  if (existingUserError) throw existingUserError;
  if (existingUser) {
    const { data: linked, error: linkError } = await supabase.from("access_keys").update({ user_id: existingUser.id, updated_at: nowIso() }).eq("id", key.id).is("user_id", null).select("*").maybeSingle();
    if (linkError) throw linkError;
    if (linked) return linked;
  }

  const latestKey = await getKey(String(key.key_value));
  if (latestKey?.user_id) return latestKey;
  throw new ApiError(500, "Could not register this user account.");
}

function keyPayload(key: Record<string, unknown>): Record<string, unknown> {
  return { id: key.id, key: key.key_value, user_id: key.user_id || null, label: key.label || "", status: key.status, max_devices: key.max_devices, activated_at: key.activated_at, expires_at: key.expires_at, expired: isExpired(key) };
}

function cookieToken(req: Request): string {
  const raw = req.headers.get(ADMIN_TOKEN_HEADER) || "";
  if (raw) return raw;
  const cookie = req.headers.get("cookie") || "";
  const found = cookie.split(";").map((part) => part.trim()).find((part) => part.startsWith("rl_admin_session="));
  return found ? found.slice("rl_admin_session=".length) : "";
}

async function requireAdmin(req: Request): Promise<void> {
  const token = cookieToken(req);
  if (!token) throw new ApiError(401, "Admin login required.");
  const tokenHash = await sha256(token);
  const { data, error } = await supabase.from("admin_sessions").select("token_hash, expires_at, user_agent_hash").eq("token_hash", tokenHash).maybeSingle();
  if (error) throw error;
  if (!data || new Date(data.expires_at).getTime() <= Date.now()) throw new ApiError(401, "Admin login required.");
  const uaHash = await userAgentHash(req);
  if (data.user_agent_hash && data.user_agent_hash !== uaHash) throw new ApiError(401, "Admin login required.");
  const { error: touchError } = await supabase.from("admin_sessions").update({ last_seen: nowIso() }).eq("token_hash", tokenHash);
  if (touchError) throw touchError;
}

async function adminLogin(req: Request): Promise<Response> {
  const body = await jsonBody(req);
  const password = text(body.password, 200);
  const stored = await setting("admin_password_hash");
  if (!(await verifyPassword(password, stored))) {
    await recordSecurity("ADMIN_LOGIN", req, "", "failed");
    return response({ ok: false, error: "Wrong password." }, 401);
  }
  const token = await randomToken();
  const { error } = await supabase.from("admin_sessions").insert({ token_hash: await sha256(token), expires_at: new Date(Date.now() + ADMIN_TOKEN_MAX_AGE_MS).toISOString(), user_agent_hash: await userAgentHash(req), ip: clientIp(req) });
  if (error) throw error;
  return response({ ok: true, token, default_password: false });
}

async function appConfig(): Promise<Response> {
  return response({ brand_name: await setting("brand_name", "ReelLens"), brand_tagline: await setting("brand_tagline", "Private reel insights & analytics"), telegram_support: await setting("telegram_support"), logo_url: await setting("logo_url", "/brand-logo.svg") });
}

async function checkKey(req: Request): Promise<Response> {
  const body = await jsonBody(req);
  const keyValue = normalizeKey(body.key || req.headers.get("x-access-key"));
  const fingerprint = text(body.deviceFingerprint || body.device_fp || req.headers.get("x-device-fp"), 32).toUpperCase();
  const result = await validateKey(keyValue, fingerprint);
  if (result.error) {
    await logUsage(result.key, "AUTH_FAILED", req, result.error.status, String(result.error.body.code || "failed"), fingerprint);
    return response(result.error.body, result.error.status);
  }
  const registeredKey = await registerKeyUser(result.key!, req);
  const binding = await bindDevice(registeredKey, fingerprint, req);
  if (!binding.ok) {
    await logUsage(registeredKey, "AUTH_FAILED", req, 403, "device_limit", fingerprint);
    return response({ valid: false, code: "device_limit", error: "This key has reached its device limit." }, 403);
  }
  await logUsage(registeredKey, "LOGIN", req, 200, `device=${fingerprint}`, fingerprint);
  return response({ valid: true, ...keyPayload(registeredKey) });
}

async function statusKey(req: Request): Promise<Response> {
  const body = await jsonBody(req);
  const keyValue = normalizeKey(body.key || req.headers.get("x-access-key"));
  const fingerprint = text(body.deviceFingerprint || body.device_fp || req.headers.get("x-device-fp"), 32).toUpperCase();
  const result = await validateKey(keyValue, fingerprint);
  if (result.error) return response(result.error.body, 200);
  const { data, error } = await supabase.from("key_devices").select("id").eq("key_id", result.key!.id).eq("fingerprint", fingerprint).maybeSingle();
  if (error) throw error;
  if (!data) return response({ valid: false, code: "device_limit", reason: "unbound", error: "This access key is not active on this device." });
  return response({ valid: true, ...keyPayload(result.key!) });
}

function userPayload(row: Record<string, unknown>, keysCount = 0, devicesCount = 0, keys: Record<string, unknown>[] = [], devices: Record<string, unknown>[] = []): Record<string, unknown> {
  const ipAddresses = Array.from(new Set([row.last_ip, ...devices.map((device) => device.last_ip)].filter(Boolean)));
  return { id: row.id, name: row.name, telegram: row.telegram || "", email: row.email || "", phone: row.phone || "", notes: row.notes || "", status: row.status, created_at: row.created_at, account_key_id: row.account_key_id || null, last_ip: row.last_ip || "", ip_addresses: ipAddresses, keys, devices, keys_count: keysCount, devices_count: devicesCount };
}

async function adminUsers(req: Request, method: string, tail: string): Promise<Response> {
  if (method === "GET" && !tail) {
    const { data, error } = await supabase.from("reel_users").select("*").order("created_at", { ascending: false });
    if (error) throw error;
    const { data: keys, error: keysError } = await supabase.from("access_keys").select("id,key_value,user_id,label,status,expires_at");
    if (keysError) throw keysError;
    const { data: devices, error: devicesError } = await supabase.from("key_devices").select("id,key_id,fingerprint,last_ip,last_seen");
    if (devicesError) throw devicesError;
    return response({ users: (data || []).map((row) => {
      const userKeys = (keys || []).filter((key) => key.user_id === row.id);
      const userDevices = (devices || []).filter((device) => userKeys.some((key) => key.id === device.key_id));
      return userPayload(row, userKeys.length, userDevices.length, userKeys, userDevices);
    }) });
  }
  if (method === "POST" && !tail) {
    const body = await jsonBody(req);
    const name = text(body.name, 120);
    if (!name) throw new ApiError(400, "User name is required.");
    const { data, error } = await supabase.from("reel_users").insert({ name, telegram: text(body.telegram, 255), email: text(body.email, 180), phone: text(body.phone, 80), notes: text(body.notes, 1000), status: ["active", "disabled"].includes(text(body.status)) ? text(body.status) : "active" }).select().single();
    if (error) throw error;
    return response({ ok: true, user: userPayload(data) }, 201);
  }
  if (!tail) throw new ApiError(404, "User not found.");
  const { data: existing, error: existingError } = await supabase.from("reel_users").select("*").eq("id", tail).maybeSingle();
  if (existingError) throw existingError;
  if (!existing) throw new ApiError(404, "User not found.");
  if (method === "DELETE") {
    const { count } = await supabase.from("access_keys").select("id", { count: "exact", head: true }).eq("user_id", tail);
    if ((count || 0) > 0) throw new ApiError(409, "Move or delete this user's keys first.");
    const { error } = await supabase.from("reel_users").delete().eq("id", tail);
    if (error) throw error;
    return response({ ok: true });
  }
  if (method === "PATCH" || method === "PUT") {
    const body = await jsonBody(req);
    const name = text(body.name ?? existing.name, 120);
    if (!name) throw new ApiError(400, "User name is required.");
    const status = ["active", "disabled"].includes(text(body.status ?? existing.status)) ? text(body.status ?? existing.status) : "active";
    const { data, error } = await supabase.from("reel_users").update({ name, telegram: text(body.telegram ?? existing.telegram, 255), email: text(body.email ?? existing.email, 180), phone: text(body.phone ?? existing.phone, 80), notes: text(body.notes ?? existing.notes, 1000), status, updated_at: nowIso() }).eq("id", tail).select().single();
    if (error) throw error;
    return response({ ok: true, user: userPayload(data) });
  }
  throw new ApiError(405, "Method not allowed.");
}

function generatedKey(): string {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  const raw = Array.from(bytes, (byte) => chars[byte % chars.length]).join("");
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8)}`;
}

function expiry(value: unknown): string | null {
  const raw = text(value, 50);
  if (!raw) return null;
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T23:59:59.999Z` : raw;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) throw new ApiError(400, "Expiry date is invalid.");
  return date.toISOString();
}

async function keyList(): Promise<Record<string, unknown>[]> {
  const { data, error } = await supabase.from("access_keys").select("*").order("created_at", { ascending: false });
  if (error) throw error;
  const { data: devices, error: devicesError } = await supabase.from("key_devices").select("key_id");
  if (devicesError) throw devicesError;
  const { data: logs, error: logsError } = await supabase.from("usage_logs").select("key_id,created_at").order("created_at", { ascending: false }).limit(5000);
  if (logsError) throw logsError;
  const userIds = Array.from(new Set((data || []).map((row) => row.user_id).filter(Boolean)));
  const { data: users, error: usersError } = userIds.length ? await supabase.from("reel_users").select("id,name,telegram").in("id", userIds) : { data: [], error: null };
  if (usersError) throw usersError;
  return (data || []).map((row) => {
    const relatedDevices = (devices || []).filter((device) => device.key_id === row.id);
    const relatedLogs = (logs || []).filter((log) => log.key_id === row.id);
    const latest = relatedLogs[0]?.created_at || null;
    const owner = (users || []).find((user) => user.id === row.user_id);
    return { ...row, key: row.key_value, user_name: owner?.name || "", user_telegram: owner?.telegram || "", devices_count: relatedDevices.length, requests_count: relatedLogs.length, last_request_at: latest, expired: isExpired(row) };
  });
}

async function adminKeys(req: Request, method: string, tail: string): Promise<Response> {
  if (method === "GET" && !tail) return response({ keys: await keyList() });
  if (method === "POST" && !tail) {
    const body = await jsonBody(req);
    const keyValue = normalizeKey(body.key || generatedKey());
    if (!validKey(keyValue)) throw new ApiError(400, "Custom key must be in XXXX-XXXX-XXXX format.");
    const userId = await resolveUserId(body.user_id);
    const { data, error } = await supabase.from("access_keys").insert({ key_value: keyValue, user_id: userId, label: text(body.label, 120), max_devices: Math.max(1, Math.min(100, Number(body.max_devices) || 1)), expires_at: expiry(body.expires_at), notes: text(body.notes, 1000), status: "active" }).select().single();
    if (error) throw error;
    return response({ ok: true, key: { ...data, key: data.key_value, expired: false } }, 201);
  }
  if (!tail) throw new ApiError(404, "Key not found.");
  const { data: existing, error: existingError } = await supabase.from("access_keys").select("*").eq("id", tail).maybeSingle();
  if (existingError) throw existingError;
  if (!existing) throw new ApiError(404, "Key not found.");
  if (method === "DELETE") {
    const { error } = await supabase.from("access_keys").delete().eq("id", tail);
    if (error) throw error;
    return response({ ok: true });
  }
  if (method === "PATCH" || method === "PUT") {
    const body = await jsonBody(req);
    const status = ["active", "paused", "revoked"].includes(text(body.status ?? existing.status)) ? text(body.status ?? existing.status) : existing.status;
    const requestedUserId = Object.prototype.hasOwnProperty.call(body, "user_id") ? body.user_id : existing.user_id;
    const userId = await resolveUserId(requestedUserId);
    const { data, error } = await supabase.from("access_keys").update({ user_id: userId, label: text(body.label ?? existing.label, 120), status, max_devices: Math.max(1, Math.min(100, Number(body.max_devices ?? existing.max_devices) || 1)), expires_at: expiry(body.expires_at ?? existing.expires_at), notes: text(body.notes ?? existing.notes, 1000), updated_at: nowIso() }).eq("id", tail).select().single();
    if (error) throw error;
    return response({ ok: true, key: { ...data, key: data.key_value, expired: isExpired(data) } });
  }
  throw new ApiError(405, "Method not allowed.");
}

async function overview(): Promise<Response> {
  const [{ count: users }, { count: keys }, { count: activeKeys }, { count: devices }, { count: requests }, { data: recent }] = await Promise.all([
    supabase.from("reel_users").select("id", { count: "exact", head: true }),
    supabase.from("access_keys").select("id", { count: "exact", head: true }),
    supabase.from("access_keys").select("id", { count: "exact", head: true }).eq("status", "active"),
    supabase.from("key_devices").select("id", { count: "exact", head: true }),
    supabase.from("usage_logs").select("id", { count: "exact", head: true }),
    supabase.from("usage_logs").select("*").order("created_at", { ascending: false }).limit(12),
  ]);
  return response({ stats: { users: users || 0, keys: keys || 0, active_keys: activeKeys || 0, devices: devices || 0, requests: requests || 0, requests_today: 0 },  top_keys: (await keyList()).slice(0, 6), recent_logs: recent || [] });
}

async function devices(method: string, tail: string): Promise<Response> {
  if (method === "GET" && !tail) {
    const { data: deviceRows, error: devicesError } = await supabase.from("key_devices").select("*").order("last_seen", { ascending: false });
    if (devicesError) throw devicesError;
    const keyIds = Array.from(new Set((deviceRows || []).map((row) => row.key_id).filter(Boolean)));
    const { data: keyRows, error: keysError } = keyIds.length ? await supabase.from("access_keys").select("id,key_value,label,user_id").in("id", keyIds) : { data: [], error: null };
    if (keysError) throw keysError;
    const userIds = Array.from(new Set((keyRows || []).map((row) => row.user_id).filter(Boolean)));
    const { data: userRows, error: usersError } = userIds.length ? await supabase.from("reel_users").select("id,name").in("id", userIds) : { data: [], error: null };
    if (usersError) throw usersError;
    return response({ devices: (deviceRows || []).map((row) => {
      const key = (keyRows || []).find((item) => item.id === row.key_id);
      const user = (userRows || []).find((item) => item.id === key?.user_id);
      return { ...row, key_value: key?.key_value || "", key_label: key?.label || "", user_name: user?.name || "", fingerprint: row.fingerprint };
    }) });
  }
  if (method === "DELETE" && tail) {
    const { error } = await supabase.from("key_devices").delete().eq("id", tail);
    if (error) throw error;
    return response({ ok: true });
  }
  throw new ApiError(404, "Device not found.");
}

async function logs(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const limit = Math.max(1, Math.min(300, Number(url.searchParams.get("limit") || 100)));
  let query = supabase.from("usage_logs").select("*").order("created_at", { ascending: false }).limit(limit);
  if (url.searchParams.get("key_id")) query = query.eq("key_id", url.searchParams.get("key_id"));
  if (url.searchParams.get("action")) query = query.eq("action", url.searchParams.get("action"));
  const { data, error, count } = await query;
  if (error) throw error;
  return response({ logs: data || [], total: count || (data || []).length, limit });
}

async function settings(req: Request, method: string): Promise<Response> {
  if (method === "GET") {
    const apiKey = await setting("scrap_api_key");
    return response({ brand_name: await setting("brand_name", "ReelLens"), brand_tagline: await setting("brand_tagline"), telegram_support: await setting("telegram_support"), logo_url: await setting("logo_url", "/brand-logo.svg"), api_mode: await setting("api_mode", "mock"), scrap_api_base: await setting("scrap_api_base"), scrap_api_key_set: Boolean(apiKey), scrap_api_key_hint: apiKey ? `••••••${apiKey.slice(-4)}` : "", scrap_device_fp: await setting("scrap_device_fp"), default_password: false });
  }
  const body = await jsonBody(req);
  for (const key of ["brand_name", "brand_tagline", "telegram_support", "logo_url", "api_mode", "scrap_api_base", "scrap_device_fp"]) {
    if (!(key in body)) continue;
    const value = key === "telegram_support" ? telegramUrl(body[key]) : text(body[key], key === "logo_url" ? 400000 : 1000);
    await setSetting(key, value);
  }
  if (body.clear_scrap_api_key) await setSetting("scrap_api_key", "");
  else if (text(body.scrap_api_key)) await setSetting("scrap_api_key", text(body.scrap_api_key, 1000));
  return settings(req, "GET");
}

async function changePassword(req: Request): Promise<Response> {
  const body = await jsonBody(req);
  if (text(body.new_password, 200).length < 8) throw new ApiError(400, "New password must be at least 8 characters.");
  if (!(await verifyPassword(text(body.current_password, 200), await setting("admin_password_hash")))) throw new ApiError(403, "Current password is wrong.");
  const saltBytes = new Uint8Array(16); crypto.getRandomValues(saltBytes);
  const salt = Array.from(saltBytes).map((part) => part.toString(16).padStart(2, "0")).join("");
  const key = await crypto.subtle.importKey("raw", encoder.encode(text(body.new_password, 200)), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt: encoder.encode(salt), iterations: 120000, hash: "SHA-256" }, key, 256);
  const digest = Array.from(new Uint8Array(bits)).map((part) => part.toString(16).padStart(2, "0")).join("");
  await setSetting("admin_password_hash", `${salt}$${digest}`);
  await supabase.from("admin_sessions").delete().neq("token_hash", "");
  return response({ ok: true });
}

async function route(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const marker = "/app-api";
  const path = url.pathname.includes(marker) ? url.pathname.slice(url.pathname.indexOf(marker) + marker.length) || "/" : url.pathname;
  const method = req.method;
  if (path === "/api/app-config" && method === "GET") return appConfig();
  if (path === "/api/check-key-status" && method === "POST") return checkKey(req);
  if (path === "/api/key-status" && method === "POST") return statusKey(req);
  if (path === "/api/logout-device" && method === "POST") {
    const body = await jsonBody(req); const key = await getKey(normalizeKey(body.key));
    if (key) { const fp = text(body.device_fp || body.deviceFingerprint).toUpperCase(); await supabase.from("key_devices").delete().eq("key_id", key.id).eq("fingerprint", fp); await logUsage(key, "LOGOUT", req, 200, "device_unbound", fp); }
    return response({ ok: true });
  }
  if (path === "/api/admin/login" && method === "POST") return adminLogin(req);
  if (path.startsWith("/api/admin")) {
    if (path === "/api/admin/logout" && method === "POST") { const token = cookieToken(req); if (token) await supabase.from("admin_sessions").delete().eq("token_hash", await sha256(token)); return response({ ok: true }); }
    await requireAdmin(req);
    if (path === "/api/admin/me" && method === "GET") return response({ ok: true, username: "admin", default_password: false });
    if (path === "/api/admin/overview" && method === "GET") return overview();
    if (path.startsWith("/api/admin/users")) return adminUsers(req, method, path.slice("/api/admin/users".length).replace(/^\//, ""));
    if (path.startsWith("/api/admin/keys/") && path.endsWith("/reset-devices") && method === "POST") { const id = path.slice("/api/admin/keys/".length, -"/reset-devices".length); await supabase.from("key_devices").delete().eq("key_id", id); return response({ ok: true }); }
    if (path.startsWith("/api/admin/keys")) return adminKeys(req, method, path.slice("/api/admin/keys".length).replace(/^\//, ""));
    if (path.startsWith("/api/admin/devices")) return devices(method, path.slice("/api/admin/devices".length).replace(/^\//, ""));
    if (path === "/api/admin/logs" && method === "GET") return logs(req);
    if (path === "/api/admin/settings" && (method === "GET" || method === "PUT" || method === "PATCH")) return settings(req, method);
    if (path === "/api/admin/password" && method === "POST") return changePassword(req);
    if (path === "/api/admin/api-test" && method === "POST") {
    const body = await jsonBody(req);
    const base = text(body.scrap_api_base, 300);
    if (!base || !/^https?:\/\//i.test(base)) return response({ ok: true, reachable: false, status: 0, preview: "Enter a valid http(s) API base URL first.", ms: 0 });
    const started = Date.now();
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const testRes = await fetch(base, { signal: controller.signal, headers: { "Accept": "application/json" } });
      clearTimeout(timer);
      const preview = (await testRes.text()).slice(0, 220);
      return response({ ok: true, reachable: true, status: testRes.status, content_type: testRes.headers.get("content-type") || "", preview, ms: Date.now() - started });
    } catch (err) {
      return response({ ok: true, reachable: false, status: 0, error: err instanceof Error ? err.message : "Connection failed", ms: Date.now() - started });
    }
  }
    throw new ApiError(404, "Unknown admin endpoint.");
  }
  throw new ApiError(404, "Not found.");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsHeaders });
  try { return await route(req); } catch (error) { return fail(error); }
});
