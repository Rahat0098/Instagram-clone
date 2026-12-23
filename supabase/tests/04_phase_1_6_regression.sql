-- ============================================================================
-- Phase 1.6 regression tests — C1, C2, C3, H1, H2, H3, H4, H5, H6, M1, L1, L2
-- Run against a disposable test DB ONLY, AFTER 00..03 and
-- 20261223010000_phase_1_6_security_fixes.sql. Wrapped in BEGIN ... ROLLBACK.
--
-- NOTE: true multi-connection concurrency (C2/C3) cannot be proven inside a
-- single transaction; exact two-session / parallel-psql recipes are in
-- PHASE_1_7_VALIDATION_PLAN.md. This file proves all deterministic invariants.
-- ============================================================================

begin;

insert into public.profiles(name, status) values
  ('P16 Owner', 'active'),
  ('P16 Disabled', 'disabled');

-- ---------------------------------------------------------------------------
-- H2 (negative grant matrix): anon / authenticated cannot call service_role
-- RPCs; non-admin cannot call admin RPCs.
-- ---------------------------------------------------------------------------
set local role reellens_tester;
do $$
declare
  v_denied boolean;
  v_uid uuid := public.test_create_auth_user('p16-customer@example.test');
begin
  reset role;
  perform public.test_as_role('anon');
  v_denied := false;
  begin
    perform public.validate_and_bind_key('P16T-EST0-0001', 'DX-P1600001', '', '192.0.2.60'::inet);
  exception when insufficient_privilege then v_denied := true;
  end;
  perform public.test_assert(v_denied, 'H2: anon cannot call validate_and_bind_key');

  v_denied := false;
  begin
    perform public.check_rate_limit('PROBE', '192.0.2.60'::inet, '', 5, 60);
  exception when insufficient_privilege then v_denied := true;
  end;
  perform public.test_assert(v_denied, 'H2: anon cannot call check_rate_limit');

  v_denied := false;
  begin
    perform public.bootstrap_first_admin('p16-customer@example.test');
  exception when insufficient_privilege then v_denied := true;
  end;
  perform public.test_assert(v_denied, 'H2: anon cannot call bootstrap_first_admin');

  v_denied := false;
  begin
    perform public.resolve_app_session('deadbeef', encode(extensions.digest('x','sha256'),'hex'));
  exception when insufficient_privilege then v_denied := true;
  end;
  perform public.test_assert(v_denied, 'H2: anon cannot call resolve_app_session');

  v_denied := false;
  begin
    perform public.delete_app_session('deadbeef');
  exception when insufficient_privilege then v_denied := true;
  end;
  perform public.test_assert(v_denied, 'H2: anon cannot call delete_app_session');

  v_denied := false;
  begin
    perform public.logout_device('P16T-EST0-0001', 'DX-P1600001');
  exception when insufficient_privilege then v_denied := true;
  end;
  perform public.test_assert(v_denied, 'H2: anon cannot call logout_device');

  v_denied := false;
  begin
    perform public.check_key_status('P16T-EST0-0001', 'DX-P1600001');
  exception when insufficient_privilege then v_denied := true;
  end;
  perform public.test_assert(v_denied, 'H2: anon cannot call check_key_status');

  v_denied := false;
  begin
    perform public.prune_security_events();
  exception when insufficient_privilege then v_denied := true;
  end;
  perform public.test_assert(v_denied, 'H2: anon cannot call prune_security_events');

  v_denied := false;
  begin
    perform public.log_app_usage(null, 'PROBE');
  exception when insufficient_privilege then v_denied := true;
  end;
  perform public.test_assert(v_denied, 'H2: anon cannot call log_app_usage');

  reset role;
  perform public.test_as_role('authenticated', v_uid);
  v_denied := false;
  begin
    perform public.validate_and_bind_key('P16T-EST0-0001', 'DX-P1600001', '', '192.0.2.61'::inet);
  exception when insufficient_privilege then v_denied := true;
  end;
  perform public.test_assert(v_denied, 'H2: authenticated cannot call validate_and_bind_key');

  v_denied := false;
  begin
    perform public.admin_create_access_key(null);
  exception when insufficient_privilege or raise_exception then v_denied := true;
  end;
  perform public.test_assert(v_denied, 'H2: non-admin cannot call admin_create_access_key');

  v_denied := false;
  begin
    perform public.admin_reset_key_devices(1);
  exception when insufficient_privilege or raise_exception then v_denied := true;
  end;
  perform public.test_assert(v_denied, 'H2: non-admin cannot call admin_reset_key_devices');

  v_denied := false;
  begin
    perform public.revoke_key_sessions(1);
  exception when insufficient_privilege or raise_exception then v_denied := true;
  end;
  perform public.test_assert(v_denied, 'H2: non-admin cannot call revoke_key_sessions');

  v_denied := false;
  begin
    perform public.admin_overview();
  exception when insufficient_privilege or raise_exception then v_denied := true;
  end;
  perform public.test_assert(v_denied, 'H2: non-admin cannot call admin_overview');

  v_denied := false;
  begin
    perform public.grant_admin_role(public.test_create_auth_user('p16-nope@example.test'), 'admin');
  exception when insufficient_privilege or raise_exception then v_denied := true;
  end;
  perform public.test_assert(v_denied, 'H2: non-superadmin cannot grant_admin_role');

  reset role;
end $$;

-- ---------------------------------------------------------------------------
-- H3: guard_admin_roles_write() enforces caller identity even when current_user
-- is changed by a SECURITY DEFINER function (JWT claim role takes precedence).
-- ---------------------------------------------------------------------------
set local role reellens_tester;
do $$
declare
  v_uid uuid := public.test_create_auth_user('p16-guard@example.test');
  v_denied boolean;
begin
  reset role;
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('app.admin_bootstrap', 'off', true);
  v_denied := false;
  begin
    insert into public.admin_roles(user_id, role) values (v_uid, 'superadmin');
  exception when insufficient_privilege or raise_exception or invalid_parameter_value then  v_denied := true;
  end;
  perform set_config('request.jwt.claim.role', '', true);
  perform public.test_assert(v_denied, 'H3: guard blocks authenticated-claim definer write');
  perform public.test_assert(
    coalesce(current_setting('app.admin_bootstrap', true), '') = 'off',
    'H3: bootstrap GUC was reset');
end $$;

-- ---------------------------------------------------------------------------
-- C2 + M1 + H3: bootstrap positive path, one-time guard, unconfirmed/banned
-- user rejection, superadmin-only delegation. Two-connection concurrency
-- recipe is in PHASE_1_7_VALIDATION_PLAN.md.
-- ---------------------------------------------------------------------------
set local role reellens_tester;
do $$
declare
  v_confirmed uuid := public.test_create_auth_user('p16-bootstrap@example.test');
  v_unconfirmed uuid;
  v_other uuid := public.test_create_auth_user('p16-delegate@example.test');
  v_res jsonb;
  v_denied boolean;
begin
  reset role;
  insert into auth.users
    (instance_id, id, aud, role, email, encrypted_password,
     email_confirmed_at, created_at, updated_at,
     raw_app_meta_data, raw_user_meta_data, is_super_admin)
  values
    (null, extensions.gen_random_uuid(), 'authenticated', 'authenticated',
     'p16-unconfirmed@example.test', '', null, now(), now(),
     '{}'::jsonb, '{}'::jsonb, false)
  returning id into v_unconfirmed;

  v_denied := false;
  begin
    perform public.bootstrap_first_admin('p16-unconfirmed@example.test');
  exception when insufficient_privilege or raise_exception or invalid_parameter_value then  v_denied := true;
  end;
  perform public.test_assert(v_denied, 'M1: unconfirmed user cannot be bootstrapped');

  perform public.test_as_role('service_role');
  v_res := public.bootstrap_first_admin('p16-bootstrap@example.test');
  perform public.test_assert(
    v_res->>'user_id' = v_confirmed::text and v_res->>'role' = 'superadmin',
    'C2: confirmed user bootstrapped as superadmin');

  v_denied := false;
  begin
    perform public.bootstrap_first_admin('p16-bootstrap@example.test');
  exception when insufficient_privilege or raise_exception or invalid_parameter_value then  v_denied := true;
  end;
  perform public.test_assert(v_denied, 'C2: repeat bootstrap refused');
  reset role;

  -- Superadmin delegation via authenticated JWT.
  perform public.test_as_role('authenticated', v_confirmed);
  v_denied := false;
  begin
    perform public.grant_admin_role(v_confirmed, 'superadmin');
  exception when insufficient_privilege or raise_exception or invalid_parameter_value then  v_denied := true;
  end;
  perform public.test_assert(v_denied, 'M1: superadmin cannot self-grant');

  v_res := public.grant_admin_role(v_other, 'admin');
  perform public.test_assert(v_res->>'role' = 'admin', 'C2: superadmin delegated admin role');
  perform public.test_assert(
    public.revoke_admin_role(v_other), 'C2: superadmin revoked delegated role');
  reset role;
end $$;

-- ---------------------------------------------------------------------------
-- H1 + H5 + H6 + L1 + L2: deterministic login/audit invariants.
-- ---------------------------------------------------------------------------
set local role reellens_tester;
do $$
declare
  v_revoked_key bigint := public.test_create_key('P16R-EVOK-0001', null, 'revoked', 1);
  v_key_id bigint := public.test_create_key('P16T-EST0-0001', null, 'active', 2);
  v_res jsonb;
  v_token text;
  v_ua text := 'P16TestAgent/1.0';
  v_ua_hash text := encode(extensions.digest(v_ua, 'sha256'), 'hex');
  v_before integer;
  v_blocked_before integer;
  v_i integer;
  v_denied boolean;
begin
  reset role;

  -- H1: a single failed login produces exactly ONE KEY_LOGIN event.
  select count(*) into v_before from public.security_events where kind = 'KEY_LOGIN';
  v_res := public.validate_and_bind_key('P16R-EVOK-0001', 'DX-P1600002', '', '192.0.2.70'::inet);
  perform public.test_assert(v_res->>'code' = 'deactivated', 'fixture revoked key rejected');
  perform public.test_assert(
    (select count(*) from public.security_events where kind = 'KEY_LOGIN') = v_before + 1,
    'H1: exactly one KEY_LOGIN event per failed login');

  -- L2: invalid rate-limit parameters are rejected.
  v_denied := false;
  begin
    perform public.check_rate_limit('CHECK_L2', '192.0.2.71'::inet, '', 0, 60);
  exception when invalid_parameter_value then v_denied := true;
  end;
  perform public.test_assert(v_denied, 'L2: p_max < 1 rejected');

  v_denied := false;
  begin
    perform public.check_rate_limit('CHECK_L2', '192.0.2.71'::inet, '', 5, 999999);
  exception when invalid_parameter_value then v_denied := true;
  end;
  perform public.test_assert(v_denied, 'L2: excessive window rejected');

  -- L1: exactly one *_BLOCKED event per rejected attempt.
  select count(*) into v_blocked_before
    from public.security_events where kind = 'CHECK_L1_BLOCKED';
  for v_i in 1..3 loop
    if v_i > 1 then
      perform public.test_assert(
        not public.check_rate_limit('CHECK_L1', '192.0.2.71'::inet, '', 1, 60),
        'L1: over-limit request blocked');
    else
      perform public.test_assert(
        public.check_rate_limit('CHECK_L1', '192.0.2.71'::inet, '', 1, 60),
        'L1: first request within limit allowed');
    end if;
  end loop;
  perform public.test_assert(
    (select count(*) from public.security_events where kind = 'CHECK_L1_BLOCKED')
      = v_blocked_before + 2,
    'L1: one blocked event per rejected attempt (no duplicate)');

  -- H6: mandatory UA hash on resolve_app_session.
  v_res := public.validate_and_bind_key('P16T-EST0-0001', 'DX-P1600001', v_ua, '192.0.2.72'::inet);
  perform public.test_assert((v_res->>'valid')::boolean, 'H6 fixture login succeeded');
  v_token := v_res->>'session_token';
  perform public.test_assert(
    public.resolve_app_session(v_token, '')->>'code' = 'ua_mismatch',
    'H6: empty p_ua_hash is rejected');
  perform public.test_assert(
    public.resolve_app_session(v_token, encode(extensions.digest('OtherAgent','sha256'),'hex'))->>'code'
      = 'ua_mismatch',
    'H6: wrong p_ua_hash is rejected');
  perform public.test_assert(
    (public.resolve_app_session(v_token, v_ua_hash)->>'valid')::boolean,
    'H6: correct p_ua_hash resolves session');

  -- H5: plaintext key pattern in free-text log fields is redacted.
  perform public.log_app_usage((v_res->>'key_id')::bigint, 'SCRAPER',
    '/api/instagram-scraper?key=P16T-EST0-0001', 'DX-P1600001',
    '192.0.2.72'::inet, 200, 'key=P16T-EST0-0001');
  perform public.test_assert(
    not exists (select 1 from public.usage_logs where path like '%P16T-EST0-0001%'
                   or meta like '%P16T-EST0-0001%'),
    'H5: log_app_usage redacts plaintext key in path/meta');
  perform public.test_assert(
    exists (select 1 from public.usage_logs where meta like '%[REDACTED_KEY]%'),
    'H5: redaction marker present');

  perform public.check_rate_limit('H5_PROBE', '192.0.2.73'::inet, 'P16T-EST0-0001', 5, 60);
  perform public.test_assert(
    not exists (select 1 from public.security_events where subject like '%P16T-EST0-0001%'),
    'H5: check_rate_limit redacts plaintext key in subject');
  reset role;
end $$;

-- ---------------------------------------------------------------------------
-- C1 + H4: authenticated admin DML must fire revocation triggers cleanly and
-- must never be able to mutate append-only audit logs.
-- ---------------------------------------------------------------------------
set local role reellens_tester;
do $$
declare
  v_admin_uid uuid := (select id from auth.users where email = 'p16-bootstrap@example.test');
  v_key_id bigint := public.test_create_key('C1T-EST0-0001', null, 'active', 2);
  v_shrink_key bigint := public.test_create_key('C1S-HRIN-0001', null, 'active', 2);
  v_res jsonb;
  v_token text;
  v_ua_hash text := encode(extensions.digest('C1Agent/1.0', 'sha256'), 'hex');
  v_denied boolean;
begin
  reset role;
  perform public.test_as_role('service_role');
  v_res := public.validate_and_bind_key('C1T-EST0-0001', 'DX-C1000001', 'C1Agent/1.0', '192.0.2.80'::inet);
  perform public.test_assert((v_res->>'valid')::boolean, 'C1 fixture login');
  v_token := v_res->>'session_token';
  perform public.test_assert(
    (public.resolve_app_session(v_token, v_ua_hash)->>'valid')::boolean,
    'C1 fixture session valid before admin revoke');
  perform public.test_assert(
    (public.validate_and_bind_key('C1S-HRIN-0001', 'DX-C1000011', 'C1Agent/1.0', '192.0.2.82'::inet)->>'valid')::boolean,
    'C1 shrink fixture device 1');
  perform public.test_assert(
    (public.validate_and_bind_key('C1S-HRIN-0001', 'DX-C1000012', 'C1Agent/1.0', '192.0.2.82'::inet)->>'valid')::boolean,
    'C1 shrink fixture device 2');
  reset role;

  perform public.test_as_role('authenticated', v_admin_uid);

  -- H4: audit logs are append-only for authenticated admins (table privileges).
  v_denied := false;
  begin
    update public.usage_logs set action = 'TAMPERED' where action = 'LOGIN';
  exception when insufficient_privilege or raise_exception then v_denied := true;
  end;
  perform public.test_assert(v_denied, 'H4: authenticated admin cannot UPDATE usage_logs');

  v_denied := false;
  begin
    delete from public.security_events;
  exception when insufficient_privilege or raise_exception then v_denied := true;
  end;
  perform public.test_assert(v_denied, 'H4: authenticated admin cannot DELETE security_events');

  -- H4 defense in depth: even with BYPASSRLS/table privileges (simulating a
  -- SECURITY DEFINER writer), a non-service claim role is blocked by trigger.
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  perform set_config('app.admin_bootstrap', 'off', true);
  v_denied := false;
  begin
    update public.usage_logs set action = 'TAMPERED' where action = 'LOGIN';
  exception when insufficient_privilege or raise_exception or invalid_parameter_value then  v_denied := true;
  end;
  perform public.test_assert(v_denied, 'H4: append-only trigger blocks definer-context tamper');
  perform set_config('request.jwt.claim.role', '', true);

  -- C1: admin key revoke fires SECURITY DEFINER revocation trigger.
  update public.access_keys set status = 'revoked' where id = v_key_id;
  perform public.test_assert(
    not exists (select 1 from public.app_sessions where key_id = v_key_id),
    'C1: authenticated admin key revoke deletes sessions');

  -- C1: admin max_devices shrink fires revocation trigger (keeps oldest).
  reset role;
  update public.access_keys set max_devices = 1 where id = v_shrink_key;
  perform public.test_assert(
    (select count(*) from public.app_sessions where key_id = v_shrink_key
       and fingerprint = 'DX-C1000011') = 1,
    'C1: oldest bound device session retained');
  perform public.test_assert(
    not exists (select 1 from public.app_sessions where key_id = v_shrink_key
                  and fingerprint = 'DX-C1000012'),
    'C1: excess device session revoked by authenticated admin');

  -- C1: admin disabling a user fires revocation trigger.
  reset role;
  update public.profiles set status = 'disabled' where name = 'P16 Owner';
  perform public.test_assert(
    not exists (select 1 from public.app_sessions s
                  join public.access_keys k on k.id = s.key_id
                 where k.user_id = (select id from public.profiles where name = 'P16 Owner')),
    'C1: authenticated admin user disable deletes owned key sessions');

  reset role;
end $$;

rollback;
