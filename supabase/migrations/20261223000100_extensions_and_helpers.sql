-- ============================================================================
-- ReelLens Gateway — Supabase migration Phase 1 / 0001
-- Extensions, license-key helpers, admin authorization helpers, guard triggers
--
-- Safe to run on a NEW Supabase project only. Never run against production
-- without a reviewed backup/snapshot. No credentials appear in this file.
-- ============================================================================

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------------
-- License key helpers
-- Python equivalent: app_db.normalize_key() + sha256 of the normalized key.
-- Key format: XXXX-XXXX-XXXX, alphabet [A-Z0-9] (12 chars -> ~62 bits entropy).
-- Plaintext keys are NEVER stored; only the SHA-256 hex digest and a 4-char hint.
-- ---------------------------------------------------------------------------
create or replace function public.normalize_license_key(p_raw text)
returns text
language sql
immutable
strict
set search_path = ''
as $$
  with cleaned as (
    select upper(regexp_replace(p_raw, '[^A-Za-z0-9]', '', 'g')) as digits
  )
  select case
           when length(c.digits) = 12 then
             substr(c.digits, 1, 4) || '-' ||
             substr(c.digits, 5, 4) || '-' ||
             substr(c.digits, 9, 4)
           else null
         end
  from cleaned c;
$$;

create or replace function public.hash_license_key(p_key text)
returns text
language sql
immutable
strict
set search_path = ''
as $$
  select encode(extensions.digest(public.normalize_license_key(p_key), 'sha256'), 'hex');
$$;

create or replace function public.license_key_hint(p_key text)
returns text
language sql
immutable
strict
set search_path = ''
as $$
  select right(public.normalize_license_key(p_key), 4);
$$;

-- ---------------------------------------------------------------------------
-- Standard updated_at trigger
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin authorization helpers
--
-- SECURITY DEFINER is required here ONLY so that RLS policies on admin_roles
-- can check membership without infinite RLS recursion. The definer reads a
-- single authorization table and auth.uid(); it never writes and never trusts
-- client-supplied role claims. search_path is pinned to the empty string.
-- ---------------------------------------------------------------------------
create or replace function public.is_admin_role()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    auth.uid() is not null
    and exists (select 1 from public.admin_roles r where r.user_id = auth.uid()),
    false
  );
$$;

create or replace function public.is_superadmin_role()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    auth.uid() is not null
    and exists (select 1 from public.admin_roles r
                 where r.user_id = auth.uid() and r.role = 'superadmin'),
    false
  );
$$;

create or replace function public.assert_admin()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_admin_role() then
    raise exception 'admin privilege required'
      using errcode = '42501';
  end if;
end;
$$;

-- Defense in depth: only the service_role / migration role, or an explicit
-- one-time bootstrap window opened by a SECURITY DEFINER bootstrap/grant RPC,
-- may modify admin_roles. RLS alone cannot stop a compromised definer; this
-- trigger can. app.admin_bootstrap is transaction-local (`is_local = true`),
-- so set_config(..., true) in a caller cannot leak into a later transaction.
create or replace function public.guard_admin_roles_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('service_role', 'postgres', 'supabase_admin')
     or coalesce(current_setting('app.admin_bootstrap', true), '') = 'on' then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  raise exception 'direct admin_roles modification is forbidden'
    using errcode = '42501';
end;
$$;

-- Shared internal revocation helper used by triggers and admin RPCs.
-- NOT callable by anon/authenticated; authorization is enforced by callers.
create or replace function public._revoke_sessions_for_key(
  p_key_id bigint,
  p_fingerprint text default null
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted integer;
begin
  if p_fingerprint is null then
    delete from public.app_sessions where key_id = p_key_id;
  else
    delete from public.app_sessions
     where key_id = p_key_id
       and fingerprint = upper(btrim(p_fingerprint));
  end if;
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

-- Trigger: revoke all app sessions when a key becomes inactive/expired,
-- is reassigned to a disabled user, or its device limit is lowered below
-- the number of bound devices (excess sessions are removed).
create or replace function public.enforce_key_session_revocation()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_owner_disabled boolean;
begin
  if new.status <> 'active'
     or (new.expires_at is not null and new.expires_at <= now()) then
    perform public._revoke_sessions_for_key(new.id);
    return new;
  end if;

  if new.user_id is not null then
    select status = 'disabled' into v_owner_disabled
      from public.profiles where id = new.user_id;
    if coalesce(v_owner_disabled, false) then
      perform public._revoke_sessions_for_key(new.id);
      return new;
    end if;
  end if;

  -- If max_devices shrank, keep only the oldest bound device's sessions.
  if new.max_devices < old.max_devices then
    delete from public.app_sessions s
     where s.key_id = new.id
       and s.fingerprint not in (
         select d.fingerprint from public.devices d
          where d.key_id = new.id
          order by d.id asc
          limit new.max_devices
       );
  end if;

  return new;
end;
$$;

-- Trigger: disabling a user immediately revokes every session of every key
-- owned by that user (mirrors Python admin_users(status='disabled')).
create or replace function public.enforce_user_session_revocation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'disabled' and old.status <> 'disabled' then
    perform public._revoke_sessions_for_key(k.id)
      from public.access_keys k
     where k.user_id = new.id;
  end if;
  return new;
end;
$$;

-- Trigger: unbinding a device revokes that device's sessions.
-- The composite FK (key_id, fingerprint) ON DELETE CASCADE on app_sessions
-- is the primary enforcement; this trigger is explicit defense in depth.
create or replace function public.enforce_device_session_revocation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform public._revoke_sessions_for_key(old.key_id, old.fingerprint);
  return old;
end;
$$;

-- Trigger: key_hash is immutable; rotate by creating a new key instead.
create or replace function public.enforce_key_hash_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.key_hash is distinct from old.key_hash then
    raise exception 'access key value cannot be changed in place; create a new key'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Function privileges (Postgres grants EXECUTE to PUBLIC by default)
-- ---------------------------------------------------------------------------
revoke all on function public.normalize_license_key(text) from public;
revoke all on function public.hash_license_key(text) from public;
revoke all on function public.license_key_hint(text) from public;
revoke all on function public.is_admin_role() from public;
revoke all on function public.is_superadmin_role() from public;
revoke all on function public.assert_admin() from public;
revoke all on function public._revoke_sessions_for_key(bigint, text) from public;
revoke all on function public.set_updated_at() from public;
revoke all on function public.guard_admin_roles_write() from public;
revoke all on function public.enforce_key_session_revocation() from public;
revoke all on function public.enforce_user_session_revocation() from public;
revoke all on function public.enforce_device_session_revocation() from public;
revoke all on function public.enforce_key_hash_immutable() from public;

grant execute on function public.normalize_license_key(text) to anon, authenticated;
grant execute on function public.hash_license_key(text) to anon, authenticated;
grant execute on function public.license_key_hint(text) to anon, authenticated;
grant execute on function public.is_admin_role() to anon, authenticated;
grant execute on function public.is_superadmin_role() to anon, authenticated;
grant execute on function public.assert_admin() to anon, authenticated;
