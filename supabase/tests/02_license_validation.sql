-- ============================================================================
-- Tests: Atomic license validation, device binding, key expiry/revocation,
--        disabled users, device limits, read-only status, logout, rate limit
-- Requires 00_test_helpers.sql. Runs in one rolled-back transaction.
-- ============================================================================

begin;

insert into public.profiles(name, status) values
  ('Active Owner', 'active'),
  ('Disabled Owner', 'disabled');

select public.test_assert(count(*) = 2, 'fixture profiles') from public.profiles;

-- Create fixture keys under the test-only role (security definer helper).
set local role reellens_tester;
do $$
begin
  perform public.test_create_key('ABCD-EFGH-1234', null, 'active', 1);
  perform public.test_create_key('EXPI-RED0-KEY1', null, 'active', 1,
    now() - interval '1 day');
  perform public.test_create_key('REVO-KE00-0001', null, 'revoked', 1);
  perform public.test_create_key('PAUS-ED00-0001', null, 'paused', 1);
  perform public.test_create_key('DISA-BLE0-0001', null, 'active', 1);
  perform public.test_create_key('LIMI-T000-0001', null, 'active', 1);
end $$;
reset role;

-- Link the owned keys to their owner profiles (postgres only).
update public.access_keys set user_id =
  (select id from public.profiles where name = 'Active Owner')
where key_hash = public.hash_license_key('ABCD-EFGH-1234');
update public.access_keys set user_id =
  (select id from public.profiles where name = 'Disabled Owner')
where key_hash = public.hash_license_key('DISA-BLE0-0001');

-- ---------------------------------------------------------------------------
-- 1. Valid key + device binding + opaque session; no plaintext key persisted
-- ---------------------------------------------------------------------------
do $$
declare
  v_res jsonb;
  v_token text;
begin
  reset role;
  perform public.test_as_role('service_role');
  v_res := public.validate_and_bind_key('ABCD-EFGH-1234', 'DX-AAAA1111',
    'TestAgent/1.0', '203.0.113.10'::inet, 'Test Device');
  perform public.test_assert((v_res->>'valid')::boolean, 'valid key login succeeds');
  perform public.test_assert(v_res->>'key_hint' = '1234', 'key hint is last 4 chars');
  v_token := v_res->>'session_token';
  perform public.test_assert(length(v_token) = 64, 'opaque hex session token issued');

  v_res := public.validate_and_bind_key('ABCD-EFGH-1234', 'DX-AAAA1111',
    'TestAgent/1.0', '203.0.113.11'::inet);
  perform public.test_assert((v_res->>'valid')::boolean, 'same device re-login succeeds');
end $$;
reset role;

select public.test_assert(exists (select 1 from public.devices d
  where d.fingerprint = 'DX-AAAA1111'), 'device bound on first login');
select public.test_assert(
  (select count(*) from public.devices
    where key_id = (select id from public.access_keys
                     where key_hash = public.hash_license_key('ABCD-EFGH-1234'))) = 1,
  'same device not duplicated');
select public.test_assert(
  exists (select 1 from public.app_sessions s join public.access_keys k on k.id = s.key_id
     where k.key_hash = public.hash_license_key('ABCD-EFGH-1234')
       and s.ua_hash = encode(extensions.digest('TestAgent/1.0', 'sha256'), 'hex')),
  'ua_hash stored on session');
select public.test_assert(
  (select count(*) from public.usage_logs l
    where l.key_id = (select id from public.access_keys
                       where key_hash = public.hash_license_key('ABCD-EFGH-1234'))
      and l.action = 'LOGIN') = 2,
  'two LOGIN rows after two logins');
select public.test_assert(not exists (select 1 from public.access_keys
  where key_hash like '%ABCD%'), 'no plaintext key in access_keys');
select public.test_assert(not exists (select 1 from public.usage_logs
  where meta like '%ABCD-EFGH-1234%' or path like '%ABCD-EFGH-1234%'),
  'no plaintext key in usage_logs');
select public.test_assert(not exists (select 1 from public.security_events
  where subject like '%ABCD-EFGH-1234%'), 'no plaintext key in security_events');

-- Read-only status check: no new usage log rows.
do $$
declare
  v_res jsonb;
begin
  reset role;
  perform public.test_as_role('service_role');
  v_res := public.check_key_status('ABCD-EFGH-1234', 'DX-AAAA1111');
  perform public.test_assert((v_res->>'valid')::boolean, 'check_key_status valid');
end $$;
reset role;
select public.test_assert(
  (select count(*) from public.usage_logs l
    where l.key_id = (select id from public.access_keys
                       where key_hash = public.hash_license_key('ABCD-EFGH-1234'))
      and l.action = 'LOGIN') = 2,
  'check_key_status writes no usage log');

-- ---------------------------------------------------------------------------
-- 2. Invalid key / invalid fingerprint / deleted key
-- ---------------------------------------------------------------------------
do $$
declare
  v_res jsonb;
begin
  reset role;
  perform public.test_as_role('service_role');
  v_res := public.validate_and_bind_key('BAD', 'DX-AAAA1111', '', '203.0.113.20'::inet);
  perform public.test_assert(v_res->>'code' = 'invalid_key'
    and (v_res->>'http_status')::int = 400, 'bad key format');
  v_res := public.validate_and_bind_key('ZZZZ-ZZZZ-ZZZZ', 'BADFP', '', '203.0.113.20'::inet);
  perform public.test_assert(v_res->>'code' = 'invalid_device'
    and (v_res->>'http_status')::int = 400, 'bad fingerprint format');
  v_res := public.validate_and_bind_key('ZZZZ-ZZZZ-ZZZZ', 'DX-AAAA1111', '', '203.0.113.20'::inet);
  perform public.test_assert(v_res->>'code' = 'invalid_key'
    and (v_res->>'http_status')::int = 404, 'unknown key');
  v_res := public.check_key_status('ZZZZ-ZZZZ-ZZZZ', 'DX-AAAA1111');
  perform public.test_assert((v_res->>'reason')::text = 'deleted', 'status check reports deleted');
end $$;

-- ---------------------------------------------------------------------------
-- 3. Expired keys, revoked keys, paused keys, disabled users
-- ---------------------------------------------------------------------------
do $$
declare
  v_res jsonb;
begin
  reset role;
  perform public.test_as_role('service_role');
  v_res := public.validate_and_bind_key('EXPI-RED0-KEY1', 'DX-BBBB2222', '',
    '203.0.113.30'::inet);
  perform public.test_assert(v_res->>'code' = 'expired'
    and (v_res->>'http_status')::int = 403, 'expired key rejected');
  v_res := public.validate_and_bind_key('REVO-KE00-0001', 'DX-BBBB2222', '',
    '203.0.113.31'::inet);
  perform public.test_assert(v_res->>'code' = 'deactivated'
    and (v_res->>'http_status')::int = 403, 'revoked key rejected');
  v_res := public.validate_and_bind_key('PAUS-ED00-0001', 'DX-BBBB2222', '',
    '203.0.113.32'::inet);
  perform public.test_assert(v_res->>'code' = 'deactivated', 'paused key rejected');
  v_res := public.validate_and_bind_key('DISA-BLE0-0001', 'DX-BBBB2222', '',
    '203.0.113.33'::inet);
  perform public.test_assert(v_res->>'code' = 'deactivated', 'disabled user key rejected');
  v_res := public.check_key_status('REVO-KE00-0001', 'DX-BBBB2222');
  perform public.test_assert((v_res->>'reason')::text = 'revoked', 'status check reports revoked reason');
  v_res := public.check_key_status('DISA-BLE0-0001', 'DX-BBBB2222');
  perform public.test_assert((v_res->>'reason')::text = 'user_disabled', 'status check reports user_disabled');
end $$;

-- ---------------------------------------------------------------------------
-- 4. Device limits (max_devices = 1)
-- ---------------------------------------------------------------------------
do $$
declare
  v_res jsonb;
begin
  reset role;
  perform public.test_as_role('service_role');
  v_res := public.validate_and_bind_key('LIMI-T000-0001', 'DX-CCCC3333', '',
    '203.0.113.40'::inet);
  perform public.test_assert((v_res->>'valid')::boolean, 'first device bound');
  v_res := public.validate_and_bind_key('LIMI-T000-0001', 'DX-CCCC4444', '',
    '203.0.113.41'::inet);
  perform public.test_assert(v_res->>'code' = 'device_limit'
    and (v_res->>'http_status')::int = 403, 'second device blocked when max_devices=1');
end $$;
reset role;
select public.test_assert(
  (select count(*) from public.devices
    where key_id = (select id from public.access_keys
                     where key_hash = public.hash_license_key('LIMI-T000-0001'))) = 1,
  'no extra device row created');
select public.test_assert(
  (public.check_key_status('LIMI-T000-0001', 'DX-CCCC4444')->>'reason')::text = 'other_device',
  'status check reports other_device');

-- ---------------------------------------------------------------------------
-- 5. Logout device unbinds device and revokes its sessions
-- ---------------------------------------------------------------------------
do $$
declare
  v_res jsonb;
begin
  reset role;
  perform public.test_as_role('service_role');
  v_res := public.logout_device('ABCD-EFGH-1234', 'DX-AAAA1111', '203.0.113.50'::inet);
  perform public.test_assert((v_res->>'ok')::boolean, 'logout ok');
  perform public.test_assert((v_res->>'unbound')::int = 1, 'device unbound');
end $$;
reset role;
select public.test_assert(
  (select count(*) from public.app_sessions s
    join public.access_keys k on k.id = s.key_id
   where k.key_hash = public.hash_license_key('ABCD-EFGH-1234')) = 0,
  'sessions revoked for the unbound device');
select public.test_assert(
  (public.check_key_status('ABCD-EFGH-1234', 'DX-AAAA1111')->>'reason')::text = 'unbound',
  'status check reports unbound after logout');
select public.test_assert(exists (select 1 from public.usage_logs where action = 'LOGOUT'),
  'LOGOUT usage logged');

-- ---------------------------------------------------------------------------
-- 6. Distributed login rate limit (25 / 10min / IP)
-- ---------------------------------------------------------------------------
do $$
declare
  i integer;
  v_res jsonb;
  v_blocked boolean := false;
begin
  reset role;
  perform public.test_as_role('service_role');
  for i in 1..28 loop
    -- distinct unknown keys so the per-key limit (12) does not trigger first
    v_res := public.validate_and_bind_key(
      format('%s-AAAA-BBBB', lpad(i::text, 4, '0')), 'DX-AAAA1111', '',
      '198.51.100.77'::inet);
    if v_res->>'code' = 'rate_limited' then
      v_blocked := true;
      exit;
    end if;
  end loop;
  perform public.test_assert(v_blocked, 'rate limiter blocks brute force');
end $$;
reset role;
select public.test_assert(
  (select count(*) from public.security_events
    where kind = 'KEY_LOGIN' and ip::text = '198.51.100.77/32') >= 26,
  'rate limit of 25/10min/IP enforced (>=26 recorded attempts)');
select public.test_assert(exists (select 1 from public.security_events
  where kind = 'KEY_LOGIN_BLOCKED'),
  'rate-limit block event recorded');

rollback;
