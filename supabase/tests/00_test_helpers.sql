-- ============================================================================
-- ReelLens Gateway — Phase 1 SQL test helpers (TEST DATABASE ONLY)
--
-- DO NOT deploy this file to a production Supabase project. It defines
-- convenience helpers for inserting fixture auth.users rows and asserting
-- expectations when running supabase/tests/*.sql via psql or SQL Editor.
--
-- Run order: 00, 01, 02, 03, 04 (04 requires the Phase 1.6 corrective migration).
-- Each test file wraps itself in BEGIN ... ROLLBACK so no fixture data survives.
-- ============================================================================

create or replace function public.test_assert(p_condition boolean, p_message text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if p_condition is not true then
    raise exception 'TEST FAILED: %', p_message using errcode = 'P0001';
  end if;
end;
$$;

create or replace function public.test_create_auth_user(p_email text)
returns uuid
language plpgsql
set search_path = ''
as $$
declare
  v_id uuid;
begin
  insert into auth.users
    (instance_id, id, aud, role, email, encrypted_password,
     email_confirmed_at, created_at, updated_at,
     raw_app_meta_data, raw_user_meta_data, is_super_admin)
  values
    (null, extensions.gen_random_uuid(), 'authenticated', 'authenticated',
     p_email, '', now(), now(), now(), '{}'::jsonb, '{}'::jsonb, false)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.test_as_role(p_role text, p_uid uuid default null)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if p_role not in ('anon', 'authenticated', 'service_role') then
    raise exception 'invalid test role' using errcode = '22023';
  end if;
  execute format('set local role %I', p_role);
  perform set_config('request.jwt.claims',
    case when p_uid is null then json_build_object('role', p_role)::text
         else json_build_object('sub', p_uid::text, 'role', p_role)::text end, true);
  perform set_config('request.jwt.claim.role', p_role, true);
  perform set_config('request.jwt.claim.sub', coalesce(p_uid::text, ''), true);
end;
$$;

-- Creates a fixture customer key (only its hash/hint are stored).
create or replace function public.test_create_key(
  p_raw_key text,
  p_user_id uuid default null,
  p_status text default 'active',
  p_max_devices integer default 1,
  p_expires_at timestamptz default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id bigint;
begin
  insert into public.access_keys(key_hash, key_hint, user_id, status, max_devices, expires_at)
  values (public.hash_license_key(p_raw_key), public.license_key_hint(p_raw_key),
          p_user_id, p_status, p_max_devices, p_expires_at)
  returning id into v_id;
  return v_id;
end;
$$;

-- M6 hardening: dangerous test helpers must never be callable by application
-- roles. This file is TEST DATABASE ONLY; do not deploy to production (the
-- Phase 1.7 check verifies none of these functions exist in production).
--
-- test_assert is a harmless read-only boolean assertion used INSIDE DO blocks
-- while current_user is switched to anon/authenticated/service_role; it only
-- raises P0001 on false and exposes no fixtures or privileged operations.
revoke all on function public.test_assert(boolean, text) from public;
grant execute on function public.test_assert(boolean, text)
  to anon, authenticated, service_role;
revoke all on function public.test_create_auth_user(text) from public, anon, authenticated, service_role;
revoke all on function public.test_as_role(text, uuid) from public, anon, authenticated, service_role;
revoke all on function public.test_create_key(text, uuid, text, integer, timestamptz)
  from public, anon, authenticated, service_role;

-- Fixture helpers run under a dedicated TEST-ONLY role, never an application
-- role. This keeps M6 intact: anon/authenticated/service_role cannot create
-- auth users, switch roles or mint fixture keys even in a test database.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'reellens_tester') then
    create role reellens_tester nologin noinherit;
  end if;
end $$;
grant usage on schema public, extensions, auth to reellens_tester;
grant insert, select on auth.users to reellens_tester;
grant execute on function public.test_assert(boolean, text) to reellens_tester;
grant execute on function public.test_create_auth_user(text) to reellens_tester;
grant execute on function public.test_as_role(text, uuid) to reellens_tester;
grant execute on function public.test_create_key(text, uuid, text, integer, timestamptz)
  to reellens_tester;
