-- ============================================================================
-- ReelLens Gateway — Supabase migration Phase 1 / 0003
-- Row Level Security, least-privilege grants, safe function exposure
-- Requires 0001 + 0002.
-- ============================================================================

-- Enable AND force RLS on every sensitive table. `postgres`/`service_role`
-- retain BYPASSRLS for migrations, bootstrap and Edge Function operations;
-- client roles (anon/authenticated) are always subject to these policies.
alter table public.profiles enable row level security;
alter table public.access_keys enable row level security;
alter table public.devices enable row level security;
alter table public.app_sessions enable row level security;
alter table public.admin_roles enable row level security;
alter table public.usage_logs enable row level security;
alter table public.security_events enable row level security;
alter table public.app_settings enable row level security;

alter table public.profiles force row level security;
alter table public.access_keys force row level security;
alter table public.devices force row level security;
alter table public.app_sessions force row level security;
alter table public.admin_roles force row level security;
alter table public.usage_logs force row level security;
alter table public.security_events force row level security;
alter table public.app_settings force row level security;

-- base privileges: deny everything to client roles first
revoke all on all tables in schema public from anon, authenticated;
grant usage on schema public to anon, authenticated;

-- ---------------------------------------------------------------------------
-- app_settings: public branding is world-readable; admin may manage only
-- non-secret rows. is_secret = true rows are unreachable by client roles
-- (keep upstream scraper credentials in Vault / Edge Function secrets).
-- ---------------------------------------------------------------------------
grant select on public.app_settings to anon, authenticated;
grant insert, update, delete on public.app_settings to authenticated;

drop policy if exists app_settings_public_read on public.app_settings;
create policy app_settings_public_read on public.app_settings
  for select to anon, authenticated
  using (is_secret = false);

drop policy if exists app_settings_admin_write on public.app_settings;
create policy app_settings_admin_write on public.app_settings
  for all to authenticated
  using (public.is_admin_role() and is_secret = false)
  with check (public.is_admin_role() and is_secret = false);

-- ---------------------------------------------------------------------------
-- profiles: admin manages all; a customer with a linked Supabase Auth account
-- may read only their own active profile. Customers are NOT authenticated by
-- email/password for app access — license key + device binding remains the gate.
-- ---------------------------------------------------------------------------
grant select, insert, update, delete on public.profiles to authenticated;

drop policy if exists profiles_admin_all on public.profiles;
create policy profiles_admin_all on public.profiles
  for all to authenticated
  using (public.is_admin_role())
  with check (public.is_admin_role());

drop policy if exists profiles_self_read on public.profiles;
create policy profiles_self_read on public.profiles
  for select to authenticated
  using (auth_user_id = auth.uid() and status = 'active');

-- ---------------------------------------------------------------------------
-- access_keys, devices, usage_logs: admin-only. No anon access, no customer
-- direct access. Key plaintext never appears in any column.
-- ---------------------------------------------------------------------------
grant select, insert, update, delete on public.access_keys to authenticated;
grant select, insert, update, delete on public.devices to authenticated;
grant select, insert, update, delete on public.usage_logs to authenticated;

drop policy if exists access_keys_admin_all on public.access_keys;
create policy access_keys_admin_all on public.access_keys
  for all to authenticated
  using (public.is_admin_role())
  with check (public.is_admin_role());

drop policy if exists devices_admin_all on public.devices;
create policy devices_admin_all on public.devices
  for all to authenticated
  using (public.is_admin_role())
  with check (public.is_admin_role());

drop policy if exists usage_logs_admin_all on public.usage_logs;
create policy usage_logs_admin_all on public.usage_logs
  for all to authenticated
  using (public.is_admin_role())
  with check (public.is_admin_role());

-- ---------------------------------------------------------------------------
-- security_events: admin may read audit/rate-limit events, never write them
-- directly (writes go through SECURITY DEFINER RPCs or service_role).
-- ---------------------------------------------------------------------------
grant select on public.security_events to authenticated;

drop policy if exists security_events_admin_read on public.security_events;
create policy security_events_admin_read on public.security_events
  for select to authenticated
  using (public.is_admin_role());

-- ---------------------------------------------------------------------------
-- app_sessions, admin_roles: ZERO grants and ZERO policies for anon and
-- authenticated. Only SECURITY DEFINER RPCs and service_role can touch them.
-- This denies cross-user session reads and prevents self-granting admin.
-- ---------------------------------------------------------------------------
revoke all on public.app_sessions from anon, authenticated;
revoke all on public.admin_roles from anon, authenticated;

-- ---------------------------------------------------------------------------
-- Clean up default PUBLIC execute privileges on functions
-- ---------------------------------------------------------------------------
revoke all on function public.set_updated_at() from public;
revoke all on function public.guard_admin_roles_write() from public;
revoke all on function public.enforce_key_session_revocation() from public;
revoke all on function public.enforce_user_session_revocation() from public;
revoke all on function public.enforce_device_session_revocation() from public;
revoke all on function public.enforce_key_hash_immutable() from public;
