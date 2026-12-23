-- ============================================================================
-- ReelLens Gateway — Phase 1.6 corrective migration (DO NOT REWRITE HISTORY)
-- Fixes every Critical/High finding from PHASE_1_5_SECURITY_AUDIT.md:
--   C1  Revocation trigger permission failures under authenticated admin
--   C2  bootstrap_first_admin() concurrent-call race (multiple superadmins)
--   C3  Non-atomic sliding-window rate limiter under concurrency
--   H1  Duplicate KEY_LOGIN / KEY_LOGIN_BLOCKED failure events
--   H3  Bootstrap authorization guard inert inside SECURITY DEFINER writers
--   H4  Mutable audit logs (usage_logs UPDATE/DELETE)
--   H5  Plaintext license keys leaking through free-text log fields
--   H6  Empty p_ua_hash bypasses User-Agent session binding
-- Also hardens: M1 (email confirmation/ban), M4 (key collision retry),
--               L1 (duplicate blocked event), L2 (rate-limit bounds).
--
-- All SECURITY DEFINER functions pin search_path = ''.
-- Least-privilege grants are re-stated at the end.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- H5 helper: redact any XXXX-XXXX-XXXX (or whitespace/separator separated)
-- license-key-shaped substring from free-text log fields.
-- ---------------------------------------------------------------------------
create or replace function public.redact_license_key(p_text text)
returns text
language sql
immutable
strict
set search_path = ''
as $$
  select regexp_replace(
    p_text,
    '\m([A-Za-z0-9]{4})[^A-Za-z0-9]{1,4}([A-Za-z0-9]{4})[^A-Za-z0-9]{1,4}([A-Za-z0-9]{4})\M',
    '[REDACTED_KEY]',
    'gi'
  );
$$;

revoke all on function public.redact_license_key(text) from public;
grant execute on function public.redact_license_key(text) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- H3: guard_admin_roles_write() must not be bypassed just because a
-- SECURITY DEFINER function changes current_user to 'postgres'.
-- We consider the caller's JWT claim role first, falling back to current_user
-- for direct SQL Editor / psql sessions. A transaction-local bootstrap GUC
-- opens the window ONLY for the documented definer writers.
-- ---------------------------------------------------------------------------
create or replace function public.guard_admin_roles_write()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_claim_role text := nullif(current_setting('request.jwt.claim.role', true), '');
  v_effective text := coalesce(v_claim_role, current_user);
begin
  if (
      v_effective in ('service_role', 'postgres', 'supabase_admin')
      or (
        current_user in ('service_role', 'postgres', 'supabase_admin')
        and (v_claim_role is null or v_claim_role = 'service_role')
      )
      or coalesce(current_setting('app.admin_bootstrap', true), '') = 'on'
     ) then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  raise exception 'direct admin_roles modification is forbidden'
    using errcode = '42501';
end;
$$;

-- ---------------------------------------------------------------------------
-- C1: revocation trigger functions become SECURITY DEFINER (owner: postgres)
-- so authenticated admins performing DML through PostgREST can fire them.
-- _revoke_sessions_for_key stays private (NEVER granted to client roles).
-- Granting EXECUTE on trigger functions is safe: PostgreSQL forbids direct
-- invocation of trigger functions; only CREATE TRIGGER checks it.
-- ---------------------------------------------------------------------------
create or replace function public.enforce_key_session_revocation()
returns trigger
language plpgsql
security definer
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

create or replace function public.enforce_user_session_revocation()
returns trigger
language plpgsql
security definer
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

create or replace function public.enforce_device_session_revocation()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public._revoke_sessions_for_key(old.key_id, old.fingerprint);
  return old;
end;
$$;

revoke all on function public.enforce_key_session_revocation() from public;
revoke all on function public.enforce_user_session_revocation() from public;
revoke all on function public.enforce_device_session_revocation() from public;
-- Trigger execution checks ownership/SECURITY DEFINER, not EXECUTE privilege;
-- only service_role gets EXECUTE for maintenance (e.g. CREATE TRIGGER).
grant execute on function public.enforce_key_session_revocation() to service_role;
grant execute on function public.enforce_user_session_revocation() to service_role;
grant execute on function public.enforce_device_session_revocation() to service_role;

-- ---------------------------------------------------------------------------
-- H4: append-only audit trail. Client roles may SELECT usage_logs but never
-- UPDATE or DELETE it; all inserts/writes go through service_role / RPCs.
-- The trigger is defense in depth for FORCE RLS + revoked table privileges.
-- service_role/postgres retain DELETE solely for retention pruning.
-- ---------------------------------------------------------------------------
create or replace function public.enforce_audit_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_claim_role text := nullif(current_setting('request.jwt.claim.role', true), '');
  v_effective text := coalesce(v_claim_role, current_user);
begin
  if v_effective in ('service_role', 'postgres', 'supabase_admin') then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;
  raise exception 'audit logs are append-only'
    using errcode = '42501';
end;
$$;

revoke all on function public.enforce_audit_append_only() from public;
grant execute on function public.enforce_audit_append_only() to authenticated, service_role;

drop trigger if exists trg_usage_logs_append_only on public.usage_logs;
create trigger trg_usage_logs_append_only
  before update or delete on public.usage_logs
  for each row execute function public.enforce_audit_append_only();

drop trigger if exists trg_security_events_append_only on public.security_events;
create trigger trg_security_events_append_only
  before update or delete on public.security_events
  for each row execute function public.enforce_audit_append_only();

revoke insert, update, delete on public.usage_logs from authenticated;
grant select on public.usage_logs to authenticated;
drop policy if exists usage_logs_admin_all on public.usage_logs;
create policy usage_logs_admin_read on public.usage_logs
  for select to authenticated
  using (public.is_admin_role());

-- ---------------------------------------------------------------------------
-- C3 + H5 + L2: atomic concurrency-safe rate limiter.
-- A per-bucket transaction-scoped advisory lock serializes insert+count so
-- parallel requests cannot observe the same pre-insert snapshot.
-- ---------------------------------------------------------------------------
create or replace function public.check_rate_limit(
  p_kind text,
  p_ip inet,
  p_subject text default '',
  p_max integer default 10,
  p_window_seconds integer default 600
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
  v_bucket text;
  v_subject text := public.redact_license_key(left(coalesce(p_subject, ''), 200));
  v_kind text := left(coalesce(p_kind, ''), 60);
begin
  if v_kind = '' or char_length(p_kind) > 60
     or p_max is null or p_max < 1 or p_max > 100000
     or p_window_seconds is null or p_window_seconds < 1 or p_window_seconds > 86400 then
    raise exception 'invalid rate limit parameters' using errcode = '22023';
  end if;

  v_bucket := v_kind || ':' || coalesce(p_ip::text, '-') || ':' || v_subject;
  perform pg_advisory_xact_lock(
    hashtext('reellens_rl:' || v_kind),
    hashtext(v_bucket)
  );

  insert into public.security_events(kind, ip, subject, meta)
  values (v_kind, p_ip, v_subject, '');

  select count(*) into v_count
    from public.security_events e
   where e.kind = v_kind
     and e.created_at >= now() - make_interval(secs => p_window_seconds)
     and (p_ip is null or e.ip is not null and e.ip = p_ip)
     and (v_subject = '' or e.subject = v_subject);

  if v_count > p_max then
    -- H1/L1: no duplicate *_BLOCKED event; check_rate_limit already logged
    -- the attempt, and callers must not insert KEY_LOGIN_BLOCKED again.
    insert into public.security_events(kind, ip, subject, meta)
    values (left(v_kind || '_BLOCKED', 60), p_ip, v_subject, 'limit=' || p_max);
    return false;
  end if;
  return true;
end;
$$;

-- H5: sanitize every free-text field written by the usage logger.
create or replace function public.log_app_usage(
  p_key_id bigint,
  p_action text,
  p_path text default '',
  p_device_fp text default '',
  p_ip inet default null,
  p_status integer default 200,
  p_meta text default ''
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hint text := '';
  v_user_id uuid;
  v_id bigint;
begin
  if p_key_id is not null then
    select k.key_hint, k.user_id into v_hint, v_user_id
      from public.access_keys k where k.id = p_key_id;
  end if;
  insert into public.usage_logs
    (key_id, key_hint, user_id, action, path, device_fp, ip, status, meta)
  values
    (p_key_id, coalesce(v_hint, ''), v_user_id,
     left(coalesce(p_action, ''), 60),
     left(public.redact_license_key(coalesce(p_path, '')), 500),
     left(public.redact_license_key(coalesce(p_device_fp, '')), 60),
     p_ip, coalesce(p_status, 200),
     left(public.redact_license_key(coalesce(p_meta, '')), 500))
  returning id into v_id;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- H1 + H5: remove duplicate KEY_LOGIN / KEY_LOGIN_BLOCKED failure inserts.
-- check_rate_limit() already records KEY_LOGIN and *_BLOCKED exactly once.
-- ---------------------------------------------------------------------------
create or replace function public.validate_and_bind_key(
  p_raw_key text,
  p_fingerprint text,
  p_user_agent text default '',
  p_ip inet default null,
  p_device_label text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_norm_key text := public.normalize_license_key(p_raw_key);
  v_fp text := upper(btrim(coalesce(p_fingerprint, '')));
  v_key_hash text;
  v_key public.access_keys%rowtype;
  v_device public.devices%rowtype;
  v_device_count integer;
  v_owner_disabled boolean;
  v_token text;
  v_token_hash text;
  v_ua_hash text;
  v_code text;
  v_status integer;
  v_error text;
  v_result jsonb;
begin
  if v_norm_key is null or v_norm_key !~ '^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$' then
    return jsonb_build_object('valid', false, 'http_status', 400,
      'code', 'invalid_key', 'error', 'Please enter a valid access key.');
  end if;
  if v_fp !~ '^DX-[A-Z0-9]{8}$' then
    return jsonb_build_object('valid', false, 'http_status', 400,
      'code', 'invalid_device', 'error', 'Device fingerprint is missing or invalid.');
  end if;

  v_key_hash := public.hash_license_key(v_norm_key);

  -- Distributed login limits: 25 / 10min / IP and 12 / 10min / key.
  -- subject is the KEY HASH, never the plaintext key.
  if not public.check_rate_limit('KEY_LOGIN', p_ip, '', 25, 600)
     or not public.check_rate_limit('KEY_LOGIN_KEY', null, v_key_hash, 12, 600) then
    return jsonb_build_object('valid', false, 'http_status', 429,
      'code', 'rate_limited', 'error', 'Too many login attempts. Try again later.');
  end if;

  -- Serialize all concurrent login / binding attempts for this key.
  select * into v_key from public.access_keys k
   where k.key_hash = v_key_hash
   for update;

  if not found then
    v_code := 'invalid_key'; v_status := 404;
    v_error := 'Invalid access key.';
  elsif v_key.status <> 'active' then
    v_code := 'deactivated'; v_status := 403;
    v_error := 'This access key has been deactivated.';
  elsif v_key.expires_at is not null and v_key.expires_at <= now() then
    v_code := 'expired'; v_status := 403;
    v_error := 'This access key has expired.';
  else
    v_owner_disabled := false;
    if v_key.user_id is not null then
      select p.status = 'disabled' into v_owner_disabled
        from public.profiles p where p.id = v_key.user_id;
    end if;
    if coalesce(v_owner_disabled, false) then
      v_code := 'deactivated'; v_status := 403;
      v_error := 'This user account has been disabled.';
    end if;
  end if;

  if v_code is not null then
    perform public.log_app_usage(v_key.id, 'AUTH_FAILED',
      '/api/check-key-status', v_fp, p_ip, v_status, v_code);
    -- KEY_LOGIN already recorded once by check_rate_limit (H1 fix).
    return jsonb_build_object('valid', false, 'http_status', v_status,
      'code', v_code, 'error', v_error);
  end if;

  select * into v_device from public.devices d
   where d.key_id = v_key.id and d.fingerprint = v_fp;

  if found then
    update public.devices d
       set last_seen = now(),
           last_ip = coalesce(p_ip, d.last_ip),
           user_agent = case when coalesce(p_user_agent, '') <> ''
                             then left(public.redact_license_key(p_user_agent), 500)
                             else d.user_agent end,
           label = case when coalesce(p_device_label, '') <> ''
                        then left(p_device_label, 120) else d.label end,
           updated_at = now()
     where d.id = v_device.id;
  else
    select count(*) into v_device_count
      from public.devices d where d.key_id = v_key.id;
    if v_device_count >= v_key.max_devices then
      perform public.log_app_usage(v_key.id, 'AUTH_FAILED',
        '/api/check-key-status', v_fp, p_ip, 403, 'device_limit');
      return jsonb_build_object('valid', false, 'http_status', 403,
        'code', 'device_limit',
        'error', 'This key is already active on another device. Contact admin to reset the device.');
    end if;

    insert into public.devices(key_id, fingerprint, label, user_agent, last_ip)
    values (v_key.id, v_fp, left(coalesce(p_device_label, ''), 120),
            left(public.redact_license_key(coalesce(p_user_agent, '')), 500), p_ip)
    returning * into v_device;
  end if;

  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  v_token_hash := encode(extensions.digest(v_token, 'sha256'), 'hex');
  v_ua_hash := encode(extensions.digest(coalesce(p_user_agent, ''), 'sha256'), 'hex');

  insert into public.app_sessions(token_hash, key_id, fingerprint, ua_hash, ip)
  values (v_token_hash, v_key.id, v_fp, v_ua_hash, p_ip);

  perform public.log_app_usage(v_key.id, 'LOGIN',
    '/api/check-key-status', v_fp, p_ip, 200, 'device=' || v_fp);

  v_result := jsonb_build_object(
    'valid', true,
    'http_status', 200,
    'key_id', v_key.id,
    'key_hint', v_key.key_hint,
    'label', v_key.label,
    'status', v_key.status,
    'max_devices', v_key.max_devices,
    'expires_at', v_key.expires_at,
    'user_id', v_key.user_id,
    'fingerprint', v_fp,
    'session_token', v_token
  );
  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- H6: p_ua_hash is mandatory (64 lowercase hex = sha256(UA)). Callers that
-- omit it can no longer silently bypass User-Agent session binding.
-- ---------------------------------------------------------------------------
create or replace function public.resolve_app_session(
  p_token text,
  p_ua_hash text default ''
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_token_hash text;
  v_session public.app_sessions%rowtype;
  v_key public.access_keys%rowtype;
  v_owner_disabled boolean;
  v_bound boolean;
begin
  if coalesce(p_token, '') = '' then
    return jsonb_build_object('valid', false, 'code', 'no_session');
  end if;
  if coalesce(p_ua_hash, '') !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('valid', false, 'code', 'ua_mismatch');
  end if;
  v_token_hash := encode(extensions.digest(p_token, 'sha256'), 'hex');

  select * into v_session from public.app_sessions s
   where s.token_hash = v_token_hash and s.expires_at > now();
  if not found then
    return jsonb_build_object('valid', false, 'code', 'invalid_session');
  end if;
  if v_session.ua_hash <> '' and v_session.ua_hash <> p_ua_hash then
    return jsonb_build_object('valid', false, 'code', 'ua_mismatch');
  end if;

  select * into v_key from public.access_keys k where k.id = v_session.key_id;
  if not found or v_key.status <> 'active'
     or (v_key.expires_at is not null and v_key.expires_at <= now()) then
    return jsonb_build_object('valid', false, 'code', 'key_inactive');
  end if;

  v_owner_disabled := false;
  if v_key.user_id is not null then
    select p.status = 'disabled' into v_owner_disabled
      from public.profiles p where p.id = v_key.user_id;
  end if;
  if coalesce(v_owner_disabled, false) then
    return jsonb_build_object('valid', false, 'code', 'user_disabled');
  end if;

  select exists (select 1 from public.devices d
                  where d.key_id = v_key.id and d.fingerprint = v_session.fingerprint)
    into v_bound;
  if not v_bound then
    return jsonb_build_object('valid', false, 'code', 'device_unbound');
  end if;

  return jsonb_build_object('valid', true,
    'key_id', v_key.id, 'key_hint', v_key.key_hint,
    'user_id', v_key.user_id, 'fingerprint', v_session.fingerprint,
    'label', v_key.label, 'expires_at', v_key.expires_at);
end;
$$;

-- ---------------------------------------------------------------------------
-- C2 + M1 + H3: serialize admin_roles bootstrap/delegation with a transaction
-- advisory lock; verify the Auth user is confirmed and not banned; scope the
-- guard BUC to a single transaction.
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
  perform pg_advisory_xact_lock(hashtext('reellens_admin_bootstrap'));

  if exists (select 1 from public.admin_roles) then
    raise exception 'admin_roles is already initialized; bootstrap is one-time only'
      using errcode = '42501';
  end if;
  if coalesce(p_user_email, '') = '' then
    raise exception 'p_user_email is required' using errcode = '22023';
  end if;

  select u.id into v_uid
    from auth.users u
   where lower(u.email) = lower(btrim(p_user_email))
     and u.email_confirmed_at is not null
     and (u.banned_until is null or u.banned_until <= now());
  if not found then
    raise exception 'no confirmed, active Supabase Auth user exists for this email'
      using errcode = '22023';
  end if;

  perform set_config('app.admin_bootstrap', 'on', true);
  begin
    insert into public.admin_roles(user_id, role, granted_by)
    values (v_uid, 'superadmin', null);
  exception when others then
    perform set_config('app.admin_bootstrap', 'off', true);
    raise;
  end;
  perform set_config('app.admin_bootstrap', 'off', true);

  return jsonb_build_object('user_id', v_uid, 'role', 'superadmin');
end;
$$;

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
  perform pg_advisory_xact_lock(hashtext('reellens_admin_bootstrap'));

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
  if not exists (select 1 from auth.users u
                  where u.id = p_user_id
                    and u.email_confirmed_at is not null
                    and (u.banned_until is null or u.banned_until <= now())) then
    raise exception 'target Auth user does not exist or is unconfirmed/banned'
      using errcode = '22023';
  end if;

  perform set_config('app.admin_bootstrap', 'on', true);
  begin
    insert into public.admin_roles(user_id, role, granted_by)
    values (p_user_id, p_role, auth.uid())
    on conflict (user_id) do update
      set role = excluded.role,
          granted_by = excluded.granted_by;
  exception when others then
    perform set_config('app.admin_bootstrap', 'off', true);
    raise;
  end;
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
  perform pg_advisory_xact_lock(hashtext('reellens_admin_bootstrap'));

  if not public.is_superadmin_role() then
    raise exception 'superadmin privilege required'
      using errcode = '42501';
  end if;
  if p_user_id is null or p_user_id = auth.uid() then
    raise exception 'cannot revoke your own admin role'
      using errcode = '42501';
  end if;

  perform set_config('app.admin_bootstrap', 'on', true);
  begin
    with d as (
      delete from public.admin_roles r where r.user_id = p_user_id returning 1
    ) select count(*) into v_deleted from d;
  exception when others then
    perform set_config('app.admin_bootstrap', 'off', true);
    raise;
  end;
  perform set_config('app.admin_bootstrap', 'off', true);

  return v_deleted > 0;
end;
$$;

-- ---------------------------------------------------------------------------
-- M4: handle rare unique key collisions when auto-generating access keys.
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
      if v_attempt > 20 then
        raise exception 'could not generate a unique access key'
          using errcode = '50000';
      end if;
      v_bytes := extensions.gen_random_bytes(32);
      v_body := '';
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

  -- Retry on unique collision (M4) instead of bubbling 23505.
  loop
    begin
      insert into public.access_keys
        (key_hash, key_hint, user_id, label, status, max_devices, expires_at, notes)
      values
        (v_hash, v_hint, p_user_id, left(coalesce(p_label, ''), 120),
         p_status, p_max_devices, p_expires_at, left(coalesce(p_notes, ''), 1000))
      returning id into v_id;
      exit;
    exception when unique_violation then
      if coalesce(btrim(p_raw_key), '') <> '' then
        raise exception 'access key already exists' using errcode = '23505';
      end if;
      v_attempt := v_attempt + 1;
      if v_attempt > 20 then
        raise exception 'could not generate a unique access key' using errcode = '50000';
      end if;
      loop
        v_bytes := extensions.gen_random_bytes(32);
        v_body := '';
        for v_i in 0..31 loop
          v_b := get_byte(v_bytes, v_i);
          if v_b < 252 then
            v_body := v_body || substr(v_alphabet, (v_b % 36) + 1, 1);
            if length(v_body) = 12 then exit; end if;
          end if;
        end loop;
        exit when length(v_body) = 12;
      end loop;
      v_plain := substr(v_body, 1, 4) || '-' ||
                 substr(v_body, 5, 4) || '-' ||
                 substr(v_body, 9, 4);
      v_hash := public.hash_license_key(v_plain);
      v_hint := public.license_key_hint(v_plain);
    end;
  end loop;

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
-- Least-privilege grant restatement for all replaced functions.
-- ---------------------------------------------------------------------------
revoke all on function public.check_rate_limit(text, inet, text, integer, integer) from public;
revoke all on function public.log_app_usage(bigint, text, text, text, inet, integer, text) from public;
revoke all on function public.validate_and_bind_key(text, text, text, inet, text) from public;
revoke all on function public.resolve_app_session(text, text) from public;
revoke all on function public.bootstrap_first_admin(text) from public;
revoke all on function public.grant_admin_role(uuid, text) from public;
revoke all on function public.revoke_admin_role(uuid) from public;
revoke all on function public.admin_create_access_key(text, uuid, text, text, integer, timestamptz, text) from public;
revoke all on function public.guard_admin_roles_write() from public;

grant execute on function public.check_rate_limit(text, inet, text, integer, integer) to service_role;
grant execute on function public.log_app_usage(bigint, text, text, text, inet, integer, text) to service_role;
grant execute on function public.validate_and_bind_key(text, text, text, inet, text) to service_role;
grant execute on function public.resolve_app_session(text, text) to service_role;
grant execute on function public.bootstrap_first_admin(text) to service_role;
grant execute on function public.grant_admin_role(uuid, text) to authenticated;
grant execute on function public.revoke_admin_role(uuid) to authenticated;
grant execute on function public.admin_create_access_key(text, uuid, text, text, integer, timestamptz, text) to authenticated;
