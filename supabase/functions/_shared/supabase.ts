// Supabase clients and admin authorization for Edge Functions.
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { env, HttpError } from "./mod.ts";

export interface AdminIdentity {
  token: string;
  userId: string;
  email: string;
  role: "admin" | "superadmin";
}

export function supabaseUrl(): string {
  return env("SUPABASE_URL");
}

export function anonKey(): string {
  return env("SUPABASE_ANON_KEY");
}

// Service-role client for DB RPCs; NEVER exposed to the browser.
export function serviceClient(): SupabaseClient {
  return createClient(supabaseUrl(), env("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

// User-scoped client: RLS and auth.uid() reflect the authenticated admin JWT.
export function userClient(token: string): SupabaseClient {
  return createClient(supabaseUrl(), anonKey(), {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function bearerToken(req: Request): string | null {
  const auth = req.headers.get("authorization") ?? "";
  const m = auth.match(/^Bearer\s+([A-Za-z0-9._-]+)$/i);
  return m ? m[1] : null;
}

function decodeJwt(token: string): Record<string, unknown> | null {
  try {
    const part = token.split(".")[1];
    if (!part) return null;
    const base64 = part.replace(/-/g, "+").replace(/_/g, "/");
    const bin = atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "="));
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function isAuthenticatedUserJwt(token: string): boolean {
  const claims = decodeJwt(token);
  if (!claims) return false;
  return claims.role === "authenticated"
    && typeof claims.sub === "string"
    && claims.sub.length > 0
    && typeof claims.exp === "number"
    && claims.exp > Math.floor(Date.now() / 1000);
}

export async function requireAdmin(req: Request): Promise<AdminIdentity> {
  const token = bearerToken(req);
  if (!token || !isAuthenticatedUserJwt(token)) {
    throw new HttpError(401, "Admin login required.", "admin_auth_required");
  }
  // Validates the JWT against Supabase Auth (honours sign-out / session revocation).
  const { data: userData, error: userErr } = await serviceClient().auth.getUser(token);
  if (userErr || !userData.user) {
    throw new HttpError(401, "Admin session expired or revoked.", "admin_auth_required");
  }
  const user = userData.user;
  if (!user.email_confirmed_at || (user.banned_until && new Date(user.banned_until) > new Date())) {
    throw new HttpError(403, "Admin account is unconfirmed or banned.", "admin_inactive");
  }
  const { data: roleRow, error: roleErr } = await serviceClient()
    .from("admin_roles")
    .select("role")
    .eq("user_id", user.id)
    .maybeSingle();
  if (roleErr) throw new HttpError(500, "Failed to verify admin role.");
  if (!roleRow) throw new HttpError(403, "Admin privilege required.", "admin_forbidden");
  return {
    token,
    userId: user.id,
    email: user.email ?? "",
    role: roleRow.role as "admin" | "superadmin",
  };
}

export async function requireSuperadmin(req: Request): Promise<AdminIdentity> {
  const admin = await requireAdmin(req);
  if (admin.role !== "superadmin") {
    throw new HttpError(403, "Superadmin privilege required.", "superadmin_forbidden");
  }
  return admin;
}

// DB-backed atomic rate limiter (Phase 1.6 C3 fix). subject is always redacted.
export async function enforceRateLimit(
  req: Request,
  kind: string,
  max: number,
  windowSeconds: number,
  ip: string | null,
  subject = "",
): Promise<void> {
  const safeSubject = subject.replace(/[^A-Za-z0-9:_=-]/g, "").slice(0, 120);
  const { data, error } = await serviceClient().rpc("check_rate_limit", {
    p_kind: kind.slice(0, 60),
    p_ip: ip,
    p_subject: safeSubject,
    p_max: max,
    p_window_seconds: windowSeconds,
  });
  if (error) throw new HttpError(503, "Rate limiter unavailable.");
  if (data !== true) throw new HttpError(429, "Too many requests. Try again later.", "rate_limited");
}
