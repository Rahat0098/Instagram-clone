/*
# Create ReelLens access-control storage

1. Purpose
- Replaces the local-only SQLite store with durable Supabase tables for the deployed app.
- Keeps access-key state, device bindings, admin sessions, usage history, and app settings available across deployments and Edge Function instances.

2. New tables and important columns
- `app_settings`: internal settings such as the admin password hash, branding, and scraper configuration.
- `reel_users`: people who receive access keys, including status and contact details.
- `access_keys`: key value, owner, active/paused/revoked status, activation timestamp, expiry timestamp, and configurable maximum device count.
- `key_devices`: one row per key/device binding, with first/last seen timestamps and device metadata.
- `usage_logs`: login, logout, scraper, and failed-access events with timestamps and request metadata.
- `admin_sessions`: short-lived hashed admin session tokens.
- `security_events`: rate-limit and security audit records.

3. Integrity and realtime-readiness
- Foreign keys preserve relationships between users, keys, devices, and logs.
- Unique constraints prevent duplicate keys and duplicate device bindings for one key.
- Indexes support status, expiry, device counts, recent logs, and session lookups.
- `updated_at` and `last_seen` timestamps allow the application to return current state on every request.

4. Security
- Row Level Security is enabled on every table.
- No anonymous browser role can read or modify private keys, sessions, devices, or logs.
- The server-side Edge Function uses `service_role`, which is granted only the table operations it needs.
- The admin password is stored only as a one-way hash in `app_settings`, never as plaintext.
*/

CREATE TABLE IF NOT EXISTS public.app_settings (
  setting_key text PRIMARY KEY,
  setting_value text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.reel_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  telegram text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.access_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key_value text NOT NULL UNIQUE,
  user_id uuid REFERENCES public.reel_users(id) ON DELETE SET NULL,
  label text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused', 'revoked')),
  max_devices integer NOT NULL DEFAULT 1 CHECK (max_devices BETWEEN 1 AND 100),
  activated_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.key_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key_id uuid NOT NULL REFERENCES public.access_keys(id) ON DELETE CASCADE,
  fingerprint text NOT NULL,
  label text NOT NULL DEFAULT '',
  user_agent text NOT NULL DEFAULT '',
  last_ip text NOT NULL DEFAULT '',
  first_seen timestamptz NOT NULL DEFAULT now(),
  last_seen timestamptz NOT NULL DEFAULT now(),
  UNIQUE (key_id, fingerprint)
);

CREATE TABLE IF NOT EXISTS public.usage_logs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  key_id uuid REFERENCES public.access_keys(id) ON DELETE SET NULL,
  key_value text NOT NULL DEFAULT '',
  user_id uuid REFERENCES public.reel_users(id) ON DELETE SET NULL,
  action text NOT NULL,
  path text NOT NULL DEFAULT '',
  device_fp text NOT NULL DEFAULT '',
  ip text NOT NULL DEFAULT '',
  status integer NOT NULL DEFAULT 200,
  meta text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.admin_sessions (
  token_hash text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  user_agent_hash text NOT NULL DEFAULT '',
  ip text NOT NULL DEFAULT '',
  last_seen timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.security_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind text NOT NULL,
  ip text NOT NULL DEFAULT '',
  subject text NOT NULL DEFAULT '',
  meta text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS access_keys_status_expiry_idx ON public.access_keys (status, expires_at);
CREATE INDEX IF NOT EXISTS access_keys_user_idx ON public.access_keys (user_id);
CREATE INDEX IF NOT EXISTS key_devices_key_idx ON public.key_devices (key_id);
CREATE INDEX IF NOT EXISTS usage_logs_key_created_idx ON public.usage_logs (key_id, created_at DESC);
CREATE INDEX IF NOT EXISTS usage_logs_created_idx ON public.usage_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS admin_sessions_expiry_idx ON public.admin_sessions (expires_at);
CREATE INDEX IF NOT EXISTS security_events_kind_created_idx ON public.security_events (kind, created_at DESC);

ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reel_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.access_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.key_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usage_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.security_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.app_settings, public.reel_users, public.access_keys, public.key_devices, public.usage_logs, public.admin_sessions, public.security_events FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.app_settings, public.reel_users, public.access_keys, public.key_devices, public.usage_logs, public.admin_sessions, public.security_events TO service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO service_role;

DROP POLICY IF EXISTS "service_role_app_settings" ON public.app_settings;
CREATE POLICY "service_role_app_settings" ON public.app_settings FOR ALL TO service_role USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "service_role_reel_users" ON public.reel_users;
CREATE POLICY "service_role_reel_users" ON public.reel_users FOR ALL TO service_role USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "service_role_access_keys" ON public.access_keys;
CREATE POLICY "service_role_access_keys" ON public.access_keys FOR ALL TO service_role USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "service_role_key_devices" ON public.key_devices;
CREATE POLICY "service_role_key_devices" ON public.key_devices FOR ALL TO service_role USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "service_role_usage_logs" ON public.usage_logs;
CREATE POLICY "service_role_usage_logs" ON public.usage_logs FOR ALL TO service_role USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "service_role_admin_sessions" ON public.admin_sessions;
CREATE POLICY "service_role_admin_sessions" ON public.admin_sessions FOR ALL TO service_role USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS "service_role_security_events" ON public.security_events;
CREATE POLICY "service_role_security_events" ON public.security_events FOR ALL TO service_role USING (true) WITH CHECK (true);
