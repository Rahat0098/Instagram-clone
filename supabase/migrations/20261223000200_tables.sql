-- ============================================================================
-- ReelLens Gateway — Supabase migration Phase 1 / 0002
-- Core schema: profiles, access_keys, devices, app_sessions, admin_roles,
--              usage_logs, security_events, app_settings
-- Requires 20261223000100_extensions_and_helpers.sql
-- ============================================================================

-- 1. Customers / users (SQLite: users)
-- Customer access stays License Key + Device Binding; profiles do NOT
-- authenticate the app. auth_user_id is optional and only links a customer
-- to a Supabase Auth account for self-service profile reads.
create table if not exists public.profiles (
  id uuid primary key default extensions.gen_random_uuid(),
  auth_user_id uuid unique references auth.users(id) on delete set null,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  telegram text not null default '',
  email text not null default '',
  phone text not null default '',
  notes text not null default '',
  status text not null default 'active' check (status in ('active', 'disabled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. License keys (SQLite: keys)
-- Only SHA-256 hash + 4-character hint are stored. Never store plaintext keys.
create table if not exists public.access_keys (
  id bigint generated always as identity primary key,
  key_hash text not null unique check (key_hash ~ '^[0-9a-f]{64}$'),
  key_hint text not null check (key_hint ~ '^[A-Z0-9]{4}$'),
  user_id uuid references public.profiles(id) on delete set null,
  label text not null default '',
  status text not null default 'active' check (status in ('active', 'paused', 'revoked')),
  max_devices integer not null default 1 check (max_devices between 1 and 100),
  expires_at timestamptz,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. Bound devices (SQLite: devices)
create table if not exists public.devices (
  id bigint generated always as identity primary key,
  key_id bigint not null references public.access_keys(id) on delete cascade,
  fingerprint text not null check (fingerprint ~ '^DX-[A-Z0-9]{8}$'),
  label text not null default '',
  user_agent text not null default '',
  last_ip inet,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint devices_key_fingerprint_uq unique (key_id, fingerprint)
);

-- 4. Opaque app sessions (SQLite: app_sessions)
-- The composite FK guarantees a session only exists for a currently bound
-- device and is deleted automatically when that device is unbound.
-- token_hash = sha256(opaque random token); the plaintext token lives only in
-- the HttpOnly cookie issued by the Edge Function after validate_and_bind_key.
create table if not exists public.app_sessions (
  id uuid primary key default extensions.gen_random_uuid(),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  key_id bigint not null,
  fingerprint text not null check (fingerprint ~ '^DX-[A-Z0-9]{8}$'),
  ua_hash text not null default '',
  ip inet,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 days'),
  last_seen timestamptz not null default now(),
  constraint app_sessions_bound_device_fk
    foreign key (key_id, fingerprint)
    references public.devices(key_id, fingerprint)
    on delete cascade,
  constraint app_sessions_expiry_chk check (expires_at > created_at)
);

-- 5. Admin role mapping (replaces the local shared admin password)
-- Writes are restricted by RLS + guard_admin_roles_write() + bootstrap RPC.
create table if not exists public.admin_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'admin' check (role in ('admin', 'superadmin')),
  granted_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 6. Usage logs (SQLite: usage_logs)
-- SQLite stored key_value in plaintext; Postgres stores key_hint only.
create table if not exists public.usage_logs (
  id bigint generated always as identity primary key,
  key_id bigint references public.access_keys(id) on delete set null,
  key_hint text not null default '',
  user_id uuid references public.profiles(id) on delete set null,
  action text not null check (char_length(action) between 1 and 60),
  path text not null default '',
  device_fp text not null default '',
  ip inet,
  status integer not null default 200,
  meta text not null default '',
  created_at timestamptz not null default now()
);

-- 7. Security / rate-limit events (SQLite: security_events)
create table if not exists public.security_events (
  id bigint generated always as identity primary key,
  kind text not null check (char_length(kind) between 1 and 60),
  ip inet,
  subject text not null default '',
  meta text not null default '',
  created_at timestamptz not null default now()
);

-- 8. Application settings (SQLite: settings)
-- is_secret = true rows are hidden from anon/authenticated by RLS and should
-- live in Supabase Vault / Edge Function secrets in production.
create table if not exists public.app_settings (
  key text primary key check (char_length(key) between 1 and 100),
  value text not null,
  is_secret boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Indexes (SQLite 6 indexes + FK/expiry/audit indexes)
-- ---------------------------------------------------------------------------
create index if not exists idx_devices_key on public.devices(key_id);
create index if not exists idx_devices_last_seen on public.devices(last_seen desc);
create index if not exists idx_app_sessions_key on public.app_sessions(key_id);
create index if not exists idx_app_sessions_expiry on public.app_sessions(expires_at);
create index if not exists idx_logs_key on public.usage_logs(key_id);
create index if not exists idx_logs_created on public.usage_logs(created_at desc);
create index if not exists idx_logs_key_created on public.usage_logs(key_id, created_at desc);
create index if not exists idx_logs_action_created on public.usage_logs(action, created_at desc);
create index if not exists idx_security_created on public.security_events(created_at desc);
create index if not exists idx_security_kind on public.security_events(kind, created_at desc);
create index if not exists idx_security_window
  on public.security_events(kind, created_at desc, ip, subject);
create index if not exists idx_access_keys_user on public.access_keys(user_id);
create index if not exists idx_access_keys_status_expiry
  on public.access_keys(status, expires_at);
create index if not exists idx_profiles_auth_user on public.profiles(auth_user_id);

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------
drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_access_keys_updated_at on public.access_keys;
create trigger trg_access_keys_updated_at before update on public.access_keys
  for each row execute function public.set_updated_at();

drop trigger if exists trg_devices_updated_at on public.devices;
create trigger trg_devices_updated_at before update on public.devices
  for each row execute function public.set_updated_at();

drop trigger if exists trg_admin_roles_updated_at on public.admin_roles;
create trigger trg_admin_roles_updated_at before update on public.admin_roles
  for each row execute function public.set_updated_at();

drop trigger if exists trg_app_settings_updated_at on public.app_settings;
create trigger trg_app_settings_updated_at before update on public.app_settings
  for each row execute function public.set_updated_at();

drop trigger if exists trg_access_keys_hash_immutable on public.access_keys;
create trigger trg_access_keys_hash_immutable before update on public.access_keys
  for each row execute function public.enforce_key_hash_immutable();

drop trigger if exists trg_access_keys_revoke_sessions on public.access_keys;
create trigger trg_access_keys_revoke_sessions after update on public.access_keys
  for each row execute function public.enforce_key_session_revocation();

drop trigger if exists trg_profiles_revoke_sessions on public.profiles;
create trigger trg_profiles_revoke_sessions after update on public.profiles
  for each row execute function public.enforce_user_session_revocation();

drop trigger if exists trg_devices_revoke_sessions on public.devices;
create trigger trg_devices_revoke_sessions after delete on public.devices
  for each row execute function public.enforce_device_session_revocation();

drop trigger if exists trg_admin_roles_guard on public.admin_roles;
create trigger trg_admin_roles_guard
  before insert or update or delete on public.admin_roles
  for each row execute function public.guard_admin_roles_write();
