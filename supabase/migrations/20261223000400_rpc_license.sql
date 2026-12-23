-- ============================================================================
-- ReelLens Gateway — Supabase migration Phase 1 / 0004
-- Atomic license validation, device binding, opaque sessions, audit logging
--
-- Customer auth model is PRESERVED: License Key + Device Binding.
-- No customer email/password auth is introduced here.
--
-- All functions in this file are SECURITY DEFINER with search_path = '' and
-- are granted ONLY to service_role, i.e. callable from Edge Functions whose
-- runtime holds the secret. They are never callable from browser code with the
-- public anon key. Plaintext license keys and plaintext session tokens are
-- NEVER persisted: only SHA-256 hashes and a 4-character key hint are stored.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- Distributed, atomic sliding-window rate limiter (replaces MemoryLimiter)
-- Mirrors app_api.py._rate_limit_db + record_security_event.
-- Returns true when allowed, false when over limit (and records *_BLOCKED).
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
begin
  if p_kind is null or char_length(p_kind) > 60 or p_max < 1
     or p_window_seconds < 1 then
    raise exception 'invalid rate limit parameters' using errcode = '22023';
  end if;

  insert into public.security_events(kind, ip, subject, meta)
  values (left(p_kind, 60), p_ip, coalesce(left(p_subject, 200), ''), '');

  select count(*) into v_count
    from public.security_events e
   where e.kind = p_kind
     and e.created_at >= now() - make_interval(secs => p_window_seconds)
     and (p_ip is null or e.ip is not null and e.ip = p_ip)
     and (coalesce(p_subject, '') = '' or e.subject = p_subject);

  if v_count > p_max then
    insert into public.security_events(kind, ip, subject, meta)
    values (left(p_kind || '_BLOCKED', 60), p_ip,
            coalesce(left(p_subject, 200), ''), 'limit=' || p_max);
    return false;
  end if;
  return true;
end;
$$;

-- 2-day retention, matching app_db.record_security_event()
create or replace function public.prune_security_events()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted integer;
begin
  delete from public.security_events
   where created_at < now() - interval '2 days';
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

-- ---------------------------------------------------------------------------
-- Usage logging helper: accepts key_id (never a plaintext key) and derives
-- the 4-character hint from access_keys. Used by the scraper Edge Function.
-- ---------------------------------------------------------------------------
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
    (p_key_id, coalesce(v_hint, ''), v_user_id, left(p_action, 60),
     left(coalesce(p_path, ''), 500), left(coalesce(p_device_fp, ''), 60),
     p_ip, coalesce(p_status, 200), left(coalesce(p_meta, ''), 500))
  returning id into v_id;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Atomic license validation + device binding + opaque session issuance
-- Equivalent to app_db.validate_and_bind() + app_api._app_cookie_header().
-- Locks the key row FOR UPDATE so concurrent logins cannot bypass max_devices.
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
  -- Input format validation (mirrors valid_key_format / valid_fp)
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
    insert into public.security_events(kind, ip, subject, meta)
    values ('KEY_LOGIN_BLOCKED', p_ip, v_key_hash, 'rate_limit');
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
    insert into public.security_events(kind, ip, subject, meta)
    values ('KEY_LOGIN', p_ip, v_key_hash, v_code);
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
                             then left(p_user_agent, 500) else d.user_agent end,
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
      insert into public.security_events(kind, ip, subject, meta)
      values ('KEY_LOGIN', p_ip, v_key_hash, 'device_limit');
      return jsonb_build_object('valid', false, 'http_status', 403,
        'code', 'device_limit',
        'error', 'This key is already active on another device. Contact admin to reset the device.');
    end if;

    insert into public.devices(key_id, fingerprint, label, user_agent, last_ip)
    values (v_key.id, v_fp, left(coalesce(p_device_label, ''), 120),
            left(coalesce(p_user_agent, ''), 500), p_ip)
    returning * into v_device;
  end if;

  -- Opaque session token: plaintext returned once to the Edge Function for
  -- the HttpOnly cookie; only its SHA-256 hash is stored in app_sessions.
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
-- Read-only polling status (mirrors /api/key-status).
-- NEVER binds a device, NEVER writes usage_logs or security_events.
-- ---------------------------------------------------------------------------
create or replace function public.check_key_status(
  p_raw_key text,
  p_fingerprint text
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_norm_key text := public.normalize_license_key(p_raw_key);
  v_fp text := upper(btrim(coalesce(p_fingerprint, '')));
  v_key public.access_keys%rowtype;
  v_owner_disabled boolean;
  v_bound boolean := false;
  v_any_devices boolean := false;
begin
  if v_norm_key is null or v_norm_key !~ '^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$' then
    return jsonb_build_object('valid', false, 'code', 'invalid_key',
      'error', 'Invalid access key.');
  end if;
  if v_fp !~ '^DX-[A-Z0-9]{8}$' then
    return jsonb_build_object('valid', false, 'code', 'invalid_device',
      'error', 'Device fingerprint is missing or invalid.');
  end if;

  select * into v_key from public.access_keys k
   where k.key_hash = public.hash_license_key(v_norm_key);
  if not found then
    return jsonb_build_object('valid', false, 'code', 'invalid_key',
      'reason', 'deleted', 'error', 'This access key has been deleted.');
  end if;
  if v_key.status <> 'active' then
    return jsonb_build_object('valid', false, 'code', 'deactivated',
      'reason', v_key.status, 'error', 'This access key has been deactivated.');
  end if;
  if v_key.expires_at is not null and v_key.expires_at <= now() then
    return jsonb_build_object('valid', false, 'code', 'expired',
      'expires_at', v_key.expires_at, 'error', 'This access key has expired.');
  end if;

  v_owner_disabled := false;
  if v_key.user_id is not null then
    select p.status = 'disabled' into v_owner_disabled
      from public.profiles p where p.id = v_key.user_id;
  end if;
  if coalesce(v_owner_disabled, false) then
    return jsonb_build_object('valid', false, 'code', 'deactivated',
      'reason', 'user_disabled', 'error', 'This user account has been disabled.');
  end if;

  select exists (select 1 from public.devices d where d.key_id = v_key.id and d.fingerprint = v_fp)
    into v_bound;
  select exists (select 1 from public.devices d where d.key_id = v_key.id)
    into v_any_devices;
  if not v_bound then
    return jsonb_build_object('valid', false, 'code', 'device_limit',
      'reason', case when v_any_devices then 'other_device' else 'unbound' end,
      'error', 'This access key is not active on this device.');
  end if;

  return jsonb_build_object('valid', true, 'label', v_key.label,
    'key_hint', v_key.key_hint, 'expires_at', v_key.expires_at,
    'max_devices', v_key.max_devices);
end;
$$;

-- ---------------------------------------------------------------------------
-- Device unbind + session revocation (mirrors /api/logout-device)
-- ---------------------------------------------------------------------------
create or replace function public.logout_device(
  p_raw_key text,
  p_fingerprint text,
  p_ip inet default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key public.access_keys%rowtype;
  v_fp text := upper(btrim(coalesce(p_fingerprint, '')));
  v_norm_key text := public.normalize_license_key(p_raw_key);
  v_unbound integer := 0;
  v_revoked integer := 0;
begin
  if v_norm_key is not null then
    select * into v_key from public.access_keys k
     where k.key_hash = public.hash_license_key(v_norm_key);
  end if;
  if found and v_fp ~ '^DX-[A-Z0-9]{8}$' then
    with d as (
      delete from public.devices
       where key_id = v_key.id and fingerprint = v_fp
      returning 1
    ) select count(*) into v_unbound from d;
    v_revoked := public._revoke_sessions_for_key(v_key.id, v_fp);
    perform public.log_app_usage(v_key.id, 'LOGOUT',
      '/api/logout-device', v_fp, p_ip, 200, 'unbound=' || v_unbound);
  end if;
  return jsonb_build_object('ok', true, 'unbound', v_unbound, 'revoked', v_revoked);
end;
$$;

-- ---------------------------------------------------------------------------
-- Opaque app session resolution (mirrors app_db.get_app_session + gateway gate)
-- Re-checks key/owner/device validity on every request so revoked keys or
-- unbound devices are locked out immediately, even before the 2s popup poll.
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
  v_token_hash := encode(extensions.digest(p_token, 'sha256'), 'hex');

  select * into v_session from public.app_sessions s
   where s.token_hash = v_token_hash and s.expires_at > now();
  if not found then
    return jsonb_build_object('valid', false, 'code', 'invalid_session');
  end if;
  if coalesce(p_ua_hash, '') <> '' and v_session.ua_hash <> ''
     and v_session.ua_hash <> p_ua_hash then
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

create or replace function public.delete_app_session(p_token text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted integer;
begin
  with d as (
    delete from public.app_sessions s
     where s.token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex')
    returning 1
  ) select count(*) into v_deleted from d;
  return v_deleted > 0;
end;
$$;

create or replace function public.revoke_key_sessions(p_key_id bigint, p_fingerprint text default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.assert_admin();
  return public._revoke_sessions_for_key(p_key_id, p_fingerprint);
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges: service_role only (Edge Function runtime). Browser anon key
-- can never call these directly.
-- ---------------------------------------------------------------------------
revoke all on function public.check_rate_limit(text, inet, text, integer, integer) from public;
revoke all on function public.prune_security_events() from public;
revoke all on function public.log_app_usage(bigint, text, text, text, inet, integer, text) from public;
revoke all on function public.validate_and_bind_key(text, text, text, inet, text) from public;
revoke all on function public.check_key_status(text, text) from public;
revoke all on function public.logout_device(text, text, inet) from public;
revoke all on function public.resolve_app_session(text, text) from public;
revoke all on function public.delete_app_session(text) from public;
revoke all on function public.revoke_key_sessions(bigint, text) from public;

grant execute on function public.check_rate_limit(text, inet, text, integer, integer) to service_role;
grant execute on function public.prune_security_events() to service_role;
grant execute on function public.log_app_usage(bigint, text, text, text, inet, integer, text) to service_role;
grant execute on function public.validate_and_bind_key(text, text, text, inet, text) to service_role;
grant execute on function public.check_key_status(text, text) to service_role;
grant execute on function public.logout_device(text, text, inet) to service_role;
grant execute on function public.resolve_app_session(text, text) to service_role;
grant execute on function public.delete_app_session(text) to service_role;
-- revoke_key_sessions is admin-callable (assert_admin inside), not customer-callable
grant execute on function public.revoke_key_sessions(bigint, text) to authenticated;
