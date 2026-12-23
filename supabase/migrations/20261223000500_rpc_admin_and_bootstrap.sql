-- ============================================================================
-- ReelLens Gateway — Supabase migration Phase 1 / 0005
-- First-admin bootstrap, admin role management, admin RPCs
--
-- No credentials are hardcoded in this file. The first admin is an existing
-- Supabase Auth user designated once by the operator via
-- bootstrap_first_admin() (see SUPABASE_SETUP.md).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- One-time first admin bootstrap.
-- Callable ONLY by service_role (SQL Editor as postgres / deployment script),
-- never by anon or authenticated clients. Refuses to run if any admin exists.
-- The transaction-local GUC opens the guard_admin_roles_write() window only
-- for the single INSERT performed here.
-- ---------------------------------------------------------------------------
create or replace function public.bootstrap_first_admin(p_user_email text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid;
begin
  if exists (select 1 from public.admin_roles) then
    raise exception 'admin_roles is already initialized; bootstrap is one-time only'
      using errcode = '42501';
  end if;
  if coalesce(p_user_email, '') = '' then
    raise exception 'p_user_email is required' using errcode = '22023';
  end if;

  select u.id into v_uid
    from auth.users u
   where lower(u.email) = lower(btrim(p_user_email));
  if not found then
    raise exception 'no Supabase Auth user exists for this email'
      using errcode = '22023';
  end if;

  perform set_config('app.admin_bootstrap', 'on', true);
  insert into public.admin_roles(user_id, role, granted_by)
  values (v_uid, 'superadmin', null);
  perform set_config('app.admin_bootstrap', 'off', true);

  return jsonb_build_object('user_id', v_uid, 'role', 'superadmin');
end;
$$;

-- ---------------------------------------------------------------------------
-- Delegated admin role management: superadmin ONLY.
-- Regular admins cannot promote themselves or others. Self-modification is
-- blocked so an operator cannot accidentally lock themselves out.
-- ---------------------------------------------------------------------------
create or replace function public.grant_admin_role(
  p_user_id uuid,
  p_role text default 'admin'
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_superadmin_role() then
    raise exception 'superadmin privilege required'
      using errcode = '42501';
  end if;
  if p_user_id is null or p_user_id = auth.uid() then
    raise exception 'cannot grant a role to yourself or a null user'
      using errcode = '42501';
  end if;
  if p_role not in ('admin', 'superadmin') then
    raise exception 'invalid admin role' using errcode = '22023';
  end if;
  if not exists (select 1 from auth.users u where u.id = p_user_id) then
    raise exception 'target Auth user does not exist' using errcode = '22023';
  end if;

  perform set_config('app.admin_bootstrap', 'on', true);
  insert into public.admin_roles(user_id, role, granted_by)
  values (p_user_id, p_role, auth.uid())
  on conflict (user_id) do update
    set role = excluded.role,
        granted_by = excluded.granted_by;
  perform set_config('app.admin_bootstrap', 'off', true);

  return jsonb_build_object('user_id', p_user_id, 'role', p_role);
end;
$$;

create or replace function public.revoke_admin_role(p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted integer;
begin
  if not public.is_superadmin_role() then
    raise exception 'superadmin privilege required'
      using errcode = '42501';
  end if;
  if p_user_id is null or p_user_id = auth.uid() then
    raise exception 'cannot revoke your own admin role'
      using errcode = '42501';
  end if;

  perform set_config('app.admin_bootstrap', 'on', true);
  with d as (
    delete from public.admin_roles r where r.user_id = p_user_id returning 1
  ) select count(*) into v_deleted from d;
  perform set_config('app.admin_bootstrap', 'off', true);

  return v_deleted > 0;
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin key creation: generates a cryptographically random XXXX-XXXX-XXXX key
-- (or accepts an operator-supplied one) and stores ONLY its SHA-256 hash and
-- 4-character hint. Plaintext is returned exactly once in the RPC response.
-- ---------------------------------------------------------------------------
create or replace function public.admin_create_access_key(
  p_raw_key text default null,
  p_user_id uuid default null,
  p_label text default '',
  p_status text default 'active',
  p_max_devices integer default 1,
  p_expires_at timestamptz default null,
  p_notes text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plain text;
  v_body text := '';
  v_alphabet constant text := 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  v_bytes bytea;
  v_b bigint;
  v_i integer;
  v_hash text;
  v_hint text;
  v_id bigint;
  v_attempt integer := 0;
begin
  perform public.assert_admin();

  if p_status not in ('active', 'paused', 'revoked') then
    raise exception 'invalid key status' using errcode = '22023';
  end if;
  if p_max_devices < 1 or p_max_devices > 100 then
    raise exception 'max_devices must be between 1 and 100' using errcode = '22023';
  end if;
  if p_user_id is not null
     and not exists (select 1 from public.profiles p where p.id = p_user_id) then
    raise exception 'user_id does not exist' using errcode = '22023';
  end if;

  if coalesce(btrim(p_raw_key), '') <> '' then
    v_plain := public.normalize_license_key(p_raw_key);
    if v_plain is null then
      raise exception 'invalid access key format' using errcode = '22023';
    end if;
    if exists (select 1 from public.access_keys k
                where k.key_hash = public.hash_license_key(v_plain)) then
      raise exception 'access key already exists' using errcode = '23505';
    end if;
  else
    loop
      v_attempt := v_attempt + 1;
      if v_attempt > 10 then
        raise exception 'could not generate a unique access key'
          using errcode = '50000';
      end if;
      v_bytes := extensions.gen_random_bytes(32);
      v_body := '';
      -- Rejection sampling for uniform distribution over 36 characters.
      for v_i in 0..31 loop
        v_b := get_byte(v_bytes, v_i);
        if v_b < 252 then
          v_body := v_body || substr(v_alphabet, (v_b % 36) + 1, 1);
          if length(v_body) = 12 then
            exit;
          end if;
        end if;
      end loop;
      if length(v_body) = 12 then
        v_plain := substr(v_body, 1, 4) || '-' ||
                   substr(v_body, 5, 4) || '-' ||
                   substr(v_body, 9, 4);
        exit;
      end if;
    end loop;
  end if;

  v_hash := public.hash_license_key(v_plain);
  v_hint := public.license_key_hint(v_plain);

  insert into public.access_keys
    (key_hash, key_hint, user_id, label, status, max_devices, expires_at, notes)
  values
    (v_hash, v_hint, p_user_id, left(coalesce(p_label, ''), 120),
     p_status, p_max_devices, p_expires_at, left(coalesce(p_notes, ''), 1000))
  returning id into v_id;

  return jsonb_build_object(
    'id', v_id,
    'key', v_plain,           -- shown to the admin exactly once
    'key_hint', v_hint,
    'user_id', p_user_id,
    'label', p_label,
    'status', p_status,
    'max_devices', p_max_devices,
    'expires_at', p_expires_at
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin device reset (mirrors POST /api/admin/keys/<id>/reset-devices)
-- Deletes all bound devices; app_sessions cascade via composite FK + trigger.
-- ---------------------------------------------------------------------------
create or replace function public.admin_reset_key_devices(p_key_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_removed integer;
  v_revoked integer;
begin
  perform public.assert_admin();

  v_revoked := public._revoke_sessions_for_key(p_key_id);
  with d as (
    delete from public.devices where key_id = p_key_id returning 1
  ) select count(*) into v_removed from d;

  perform public.log_app_usage(p_key_id, 'ADMIN_RESET_DEVICES',
    '/api/admin/keys/reset-devices', null, null, 200,
    'removed=' || v_removed);

  return jsonb_build_object('removed_devices', v_removed, 'revoked_sessions', v_revoked);
end;
$$;

-- ---------------------------------------------------------------------------
-- Public settings editor. Secret settings are rejected; upstream scraper
-- credentials belong in Supabase Vault / Edge Function runtime secrets.
-- ---------------------------------------------------------------------------
create or replace function public.admin_set_setting(p_key text, p_value text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.assert_admin();

  if coalesce(p_key, '') not in
     ('brand_name', 'brand_tagline', 'telegram_support', 'logo_url', 'api_mode') then
    raise exception 'setting is unknown or server-only (use Vault for secrets)'
      using errcode = '42501';
  end if;

  insert into public.app_settings(key, value, is_secret)
  values (p_key, coalesce(p_value, ''), false)
  on conflict (key) do update
    set value = excluded.value,
        is_secret = false,
        updated_at = now();

  return jsonb_build_object('key', p_key, 'value', coalesce(p_value, ''));
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin overview (mirrors GET /api/admin/overview).
-- ---------------------------------------------------------------------------
create or replace function public.admin_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_stats jsonb;
  v_top_keys jsonb;
  v_recent_logs jsonb;
begin
  perform public.assert_admin();

  select jsonb_build_object(
    'users', (select count(*) from public.profiles),
    'keys', (select count(*) from public.access_keys),
    'active_keys', (select count(*) from public.access_keys k
                     where k.status = 'active'
                       and (k.expires_at is null or k.expires_at > now())),
    'devices', (select count(*) from public.devices),
    'requests', (select count(*) from public.usage_logs),
    'requests_today', (select count(*) from public.usage_logs
                        where created_at >= (date_trunc('day', now() at time zone 'utc') at time zone 'utc'))
  ) into v_stats;

  select coalesce(jsonb_agg(t order by t.requests desc), '[]'::jsonb) into v_top_keys
    from (
      select k.id, k.key_hint, k.label,
             coalesce(u.name, '') as user_name,
             count(l.id) as requests
        from public.access_keys k
        left join public.profiles u on u.id = k.user_id
        left join public.usage_logs l on l.key_id = k.id
       group by k.id, k.key_hint, k.label, u.name
       limit 10
    ) t;

  select coalesce(jsonb_agg(row_to_json(l) order by l.created_at desc), '[]'::jsonb)
    into v_recent_logs
    from (
      select l.id, l.key_id, l.key_hint, l.action, l.path, l.device_fp,
             l.ip, l.status, l.created_at
        from public.usage_logs l
       order by l.created_at desc
       limit 20
    ) l;

  return jsonb_build_object('stats', v_stats, 'top_keys', v_top_keys,
                            'recent_logs', v_recent_logs);
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
revoke all on function public.bootstrap_first_admin(text) from public;
revoke all on function public.grant_admin_role(uuid, text) from public;
revoke all on function public.revoke_admin_role(uuid) from public;
revoke all on function public.admin_create_access_key(text, uuid, text, text, integer, timestamptz, text) from public;
revoke all on function public.admin_reset_key_devices(bigint) from public;
revoke all on function public.admin_set_setting(text, text) from public;
revoke all on function public.admin_overview() from public;

grant execute on function public.bootstrap_first_admin(text) to service_role;
grant execute on function public.grant_admin_role(uuid, text) to authenticated;
grant execute on function public.revoke_admin_role(uuid) to authenticated;
grant execute on function public.admin_create_access_key(text, uuid, text, text, integer, timestamptz, text) to authenticated;
grant execute on function public.admin_reset_key_devices(bigint) to authenticated;
grant execute on function public.admin_set_setting(text, text) to authenticated;
grant execute on function public.admin_overview() to authenticated;
