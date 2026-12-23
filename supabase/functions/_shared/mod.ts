// ReelLens Gateway — shared Edge Function helpers
// No secrets are hardcoded here; all credentials come from Edge Function Secrets.

export class HttpError extends Error {
  status: number;
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const SECURITY_HEADERS: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Cache-Control": "no-store",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

export function env(name: string): string {
  const value = Deno.env.get(name)?.trim() ?? "";
  if (!value) throw new HttpError(503, `Server configuration missing: ${name}`, "server_misconfigured");
  return value;
}

export function allowedOrigins(): string[] {
  const raw = Deno.env.get("ALLOWED_ORIGIN") ?? "";
  return raw
    .split(",")
    .map((s) => s.trim().replace(/\/+$/, ""))
    .filter((s) => /^https:\/\/[A-Za-z0-9.-]+(?::\d{1,5})?$/.test(s));
}

// Fail-closed origin validation. Exact allowlist match; never wildcard.
export function verifyOrigin(req: Request): string | null {
  const origin = req.headers.get("origin");
  const list = allowedOrigins();
  if (origin !== null) {
    if (origin === "null" || !list.includes(origin)) {
      throw new HttpError(403, "Origin not allowed", "origin_denied");
    }
    return origin;
  }
  const fetchSite = req.headers.get("sec-fetch-site");
  if (fetchSite && !["none", "same-origin"].includes(fetchSite)) {
    throw new HttpError(403, "Cross-site request without Origin", "origin_denied");
  }
  return null;
}

export function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin");
  const allowed = origin && allowedOrigins().includes(origin) ? origin : null;
  return {
    ...(allowed ? {
      "Access-Control-Allow-Origin": allowed,
      "Access-Control-Allow-Credentials": "true",
    } : {}),
    Vary: "Origin",
    "Access-Control-Allow-Methods": "GET, POST, PATCH, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers":
      "Authorization, apikey, Content-Type, X-App-Session, X-Device-FP, X-Access-Key, X-Trace-Id, X-MFA-Code",
    "Access-Control-Max-Age": "600",
  };
}

export function jsonResponse(
  req: Request,
  status: number,
  body: unknown,
  extra: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body ?? {}), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      ...SECURITY_HEADERS,
      ...corsHeaders(req),
      ...extra,
    },
  });
}

export function errorResponse(req: Request, err: unknown): Response {
  if (err instanceof HttpError) {
    return jsonResponse(req, err.status, { ok: false, error: err.message, code: err.code });
  }
  console.error("[edge] unhandled error:", err instanceof Error ? err.message : String(err));
  return jsonResponse(req, 500, { ok: false, error: "Internal server error." });
}

export async function parseJsonBody(req: Request, maxBytes = 2_000_000): Promise<Record<string, unknown>> {
  const len = Number(req.headers.get("content-length") ?? "0");
  if (len > maxBytes) throw new HttpError(413, "Request body too large", "body_too_large");
  const buf = await req.arrayBuffer();
  if (buf.byteLength > maxBytes) throw new HttpError(413, "Request body too large", "body_too_large");
  if (buf.byteLength === 0) return {};
  try {
    const parsed = JSON.parse(new TextDecoder().decode(buf));
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("not an object");
    }
    return parsed as Record<string, unknown>;
  } catch {
    throw new HttpError(400, "Invalid JSON body", "invalid_json");
  }
}

export function clientIp(req: Request): string | null {
  const raw = req.headers.get("cf-connecting-ip")
    || (req.headers.get("x-forwarded-for") ?? "").split(",")[0]
    || req.headers.get("x-real-ip")
    || "";
  const ip = raw.trim();
  if (/^[0-9]{1,3}(?:\.[0-9]{1,3}){3}$/.test(ip)) {
    const parts = ip.split(".").map(Number);
    if (parts.every((n) => n >= 0 && n <= 255)) return ip;
  }
  if (/^[0-9a-fA-F:.]{2,45}$/.test(ip)) return ip;
  return null;
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Never allow a plaintext license key to survive in free-text logs or metadata.
export function redact(text: string): string {
  return String(text ?? "")
    .replace(/\b[A-Za-z0-9]{4}[^A-Za-z0-9]{1,4}[A-Za-z0-9]{4}[^A-Za-z0-9]{1,4}[A-Za-z0-9]{4}\b/gi, "[REDACTED_KEY]")
    .slice(0, 500);
}

export function normalizeKey(raw: unknown): string | null {
  const digits = String(raw ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (digits.length !== 12) return null;
  return `${digits.slice(0, 4)}-${digits.slice(4, 8)}-${digits.slice(8, 12)}`;
}

export function validFp(raw: unknown): boolean {
  return /^DX-[A-Z0-9]{8}$/.test(String(raw ?? "").trim().toUpperCase());
}

export function sessionToken(req: Request): string | null {
  const header = req.headers.get("x-app-session");
  if (header && /^[0-9a-f]{64}$/.test(header.trim())) return header.trim();
  const cookie = req.headers.get("cookie") ?? "";
  const match = cookie.match(/(?:^|;\s*)reellens_session=([0-9a-f]{64})/);
  return match ? match[1] : null;
}

export function sessionCookie(token: string, maxAgeSeconds = 60 * 60 * 24 * 30): string {
  return `reellens_session=${token}; HttpOnly; Secure; SameSite=None; Path=/; Max-Age=${maxAgeSeconds}`;
}

export function clearSessionCookie(): string {
  return "reellens_session=; HttpOnly; Secure; SameSite=None; Path=/; Max-Age=0";
}

// Strict allowlist for the image proxy: never fetch arbitrary user-supplied hosts.
const IMAGE_HOST_ALLOWLIST = [
  /^scontent-[a-z0-9.-]+\.cdninstagram\.com$/i,
  /^scontent-[a-z0-9.-]+\.fbcdn\.net$/i,
  /^i\.instagram\.com$/i,
  /^instagram\.fbcdn\.net$/i,
];

export function safeImageUrl(raw: unknown): URL {
  let url: URL;
  try {
    url = new URL(String(raw ?? ""));
  } catch {
    throw new HttpError(400, "Invalid image URL", "invalid_url");
  }
  if (url.protocol !== "https:" || url.port !== "" || url.username || url.password) {
    throw new HttpError(400, "Image URL not allowed", "invalid_url");
  }
  if (!IMAGE_HOST_ALLOWLIST.some((re) => re.test(url.hostname))) {
    throw new HttpError(400, "Image host not allowed", "invalid_host");
  }
  return url;
}

// SSRF guard for operator-configured upstream scrape endpoints.
function isPrivateHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, "");
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal")) {
    return true;
  }
  if (h === "::1" || h === "::" || h.startsWith("fc") || h.startsWith("fd") || h.startsWith("fe80:")) {
    return true;
  }
  const parts = h.split(".").map(Number);
  if (parts.length === 4 && parts.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)) {
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127 || a >= 224) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  }
  return false;
}

export function safeUpstreamBase(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new HttpError(503, "Upstream scraper base is not a valid URL", "server_misconfigured");
  }
  if (url.protocol !== "https:" || url.username || url.password || (url.port && url.port !== "443")) {
    throw new HttpError(503, "Upstream scraper base must be HTTPS without credentials", "server_misconfigured");
  }
  if (isPrivateHost(url.hostname)) {
    throw new HttpError(503, "Upstream scraper host is not allowed", "server_misconfigured");
  }
  return url;
}

export function routeOf(req: Request): string {
  const path = new URL(req.url).pathname;
  // Supabase functions gateway: /functions/v1/<fn>/<route...>
  const parts = path.split("/").filter(Boolean);
  const idx = parts.indexOf("functions");
  const afterFn = idx >= 0 ? parts.slice(idx + 3) : parts;
  return "/" + afterFn.join("/");
}
