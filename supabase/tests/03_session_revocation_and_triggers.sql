-- ============================================================================
-- Tests: Secure session revocation triggers, updated_at triggers,
--        key hash immutability, resolve_app_session, admin overview
-- Requires 00_test_helpers.sql. Runs in one rolled-back transaction.
-- ============================================================================

begin;

insert into public.profiles(name, status) values ('Trigger Owner', 'active');

select public.test_assert(count(*) = 1, 'fixture profile') from public.profiles;

-- Create fixture keys under the test-only role (security definer helper).
set local role reellens_tester;
do $$
begin
  perform public.test_create_key('REVO-SE00-0001', null, 'active', 2);
  perform public.test_create_key('EXPI-SE00-0001', null, 'active', 2);
  perform public.test_create_key('DIS1-SE00-0001', null, 'active', 2);
  perform public.test_create_key('DIS2-SE00-0001', null, 'active', 2);
  perform public.test_create_key('UNBI-ND00-0001', null, 'active', 2);
  perform public.test_create_key('SHRI-NK00-0001', null, 'active', 2);
  perform public.test_create_key('IMMU-TA00-0001', null, 'active', 1);
end $$;
reset role;

-- Link the two disabled-test keys to the Trigger Owner profile.
update public.access_keys set user_id =
  (select id from public.profiles where name = 'Trigger Owner')
where key_hash in (public.hash_license_key('DIS1-SE00-0001'),
                    public.hash_license_key('DIS2-SE00-0001'));

-- ---------------------------------------------------------------------------
-- 1. Revoking / pausing a key revokes all of its app sessions
-- ---------------------------------------------------------------------------
do $$
declare
  v_key_id bigint;
  v_res jsonb;
  v_token text;
begin
  reset role;
  v_key_id := (select id from public.access_keys
                 where key_hash = public.hash_license_key('REVO-SE00-0001'));
  perform public.test_as_role('service_role');
  v_res := public.validate_and_bind_key('REVO-SE00-0001', 'DX-1111AAAA',
    'TestAgent/1.0', '192.0.2.10'::inet);
  perform public.test_assert((v_res->>'valid')::boolean, 'login for revocation test');
  v_token := v_res->>'session_token';
  perform public.test_assert(
    (public.resolve_app_session(v_token,
      encode(extensions.digest('TestAgent/1.0', 'sha256'), 'hex'))->>'valid')::boolean,
    'resolve_app_session valid before revocation');

  reset role;
  update public.access_keys set status = 'revoked' where id = v_key_id;
  perform public.test_assert(
    not exists (select 1 from public.app_sessions where key_id = v_key_id),
    'revoking key deletes all sessions');
  perform public.test_assert(
    not (public.resolve_app_session(v_token,
      encode(extensions.digest('TestAgent/1.0', 'sha256'), 'hex'))->>'valid')::boolean,
    'resolve_app_session invalid after key revocation');
end $$;

-- ---------------------------------------------------------------------------
-- 2. Expiring a key revokes its sessions
-- ---------------------------------------------------------------------------
do $$
declare
  v_key_id bigint;
  v_res jsonb;
begin
  reset role;
  v_key_id := (select id from public.access_keys
                 where key_hash = public.hash_license_key('EXPI-SE00-0001'));
  perform public.test_as_role('service_role');
  v_res := public.validate_and_bind_key('EXPI-SE00-0001', 'DX-2222BBBB', '',
    '192.0.2.11'::inet);
  perform public.test_assert((v_res->>'valid')::boolean, 'login for expiry test');

  reset role;
  update public.access_keys set expires_at = now() - interval '1 minute'
   where id = v_key_id;
  perform public.test_assert(
    not exists (select 1 from public.app_sessions where key_id = v_key_id),
    'expiring key deletes sessions');
end $$;

-- ---------------------------------------------------------------------------
-- 3. Disabling a user revokes every session of every key they own
-- ---------------------------------------------------------------------------
do $$
declare
  v_uid uuid;
  v_k1 bigint;
  v_k2 bigint;
begin
  reset role;
  v_uid := (select id from public.profiles where name = 'Trigger Owner');
  v_k1 := (select id from public.access_keys
             where key_hash = public.hash_license_key('DIS1-SE00-0001'));
  v_k2 := (select id from public.access_keys
             where key_hash = public.hash_license_key('DIS2-SE00-0001'));

  perform public.test_as_role('service_role');
  perform public.test_assert(
    (public.validate_and_bind_key('DIS1-SE00-0001', 'DX-3333CCCC', '', '192.0.2.12'::inet)->>'valid')::boolean,
    'login key 1');
  perform public.test_assert(
    (public.validate_and_bind_key('DIS2-SE00-0001', 'DX-4444DDDD', '', '192.0.2.12'::inet)->>'valid')::boolean,
    'login key 2');
  reset role;
  perform public.test_assert(
    (select count(*) from public.app_sessions where key_id in (v_k1, v_k2)) = 2,
    'two active sessions before user disable');

  reset role;
  update public.profiles set status = 'disabled' where id = v_uid;
  perform public.test_assert(
    not exists (select 1 from public.app_sessions where key_id in (v_k1, v_k2)),
    'disabling user deletes sessions of all owned keys');
end $$;

-- ---------------------------------------------------------------------------
-- 4. Unbinding a device revokes its sessions (composite FK + trigger)
-- ---------------------------------------------------------------------------
do $$
declare
  v_key_id bigint;
begin
  reset role;
  v_key_id := (select id from public.access_keys
                 where key_hash = public.hash_license_key('UNBI-ND00-0001'));
  perform public.test_as_role('service_role');
  perform public.test_assert(
    (public.validate_and_bind_key('UNBI-ND00-0001', 'DX-5555EEEE', '', '192.0.2.13'::inet)->>'valid')::boolean,
    'login for unbind test');

  reset role;
  delete from public.devices
   where key_id = v_key_id and fingerprint = 'DX-5555EEEE';
  perform public.test_assert(
    not exists (select 1 from public.app_sessions where key_id = v_key_id),
    'deleting device cascades to sessions');
end $$;

-- ---------------------------------------------------------------------------
-- 5. Lowering max_devices trims excess sessions (keeps oldest bound device)
-- ---------------------------------------------------------------------------
do $$
declare
  v_key_id bigint;
begin
  reset role;
  v_key_id := (select id from public.access_keys
                 where key_hash = public.hash_license_key('SHRI-NK00-0001'));
  perform public.test_as_role('service_role');
  perform public.test_assert(
    (public.validate_and_bind_key('SHRI-NK00-0001', 'DX-6666FFFF', '', '192.0.2.14'::inet)->>'valid')::boolean,
    'device 1 bound');
  perform public.test_assert(
    (public.validate_and_bind_key('SHRI-NK00-0001', 'DX-77770000', '', '192.0.2.14'::inet)->>'valid')::boolean,
    'device 2 bound');
  reset role;
  perform public.test_assert(
    (select count(*) from public.devices where key_id = v_key_id) = 2,
    'two devices bound');
  perform public.test_assert(
    (select count(*) from public.app_sessions where key_id = v_key_id) = 2,
    'two sessions active');

  reset role;
  update public.access_keys set max_devices = 1 where id = v_key_id;
  perform public.test_assert(
    (select count(*) from public.app_sessions where key_id = v_key_id
       and fingerprint = 'DX-6666FFFF') = 1,
    'oldest device session retained');
  perform public.test_assert(
    not exists (select 1 from public.app_sessions where key_id = v_key_id
                 and fingerprint = 'DX-77770000'),
    'excess device session revoked');
end $$;

-- ---------------------------------------------------------------------------
-- 6. key_hash immutability + updated_at triggers + admin_create_access_key
-- ---------------------------------------------------------------------------
do $$
declare
  v_key_id bigint;
  v_denied boolean := false;
  v_uid uuid;
  v_created jsonb;
  v_updated timestamptz;
begin
  reset role;
  v_key_id := (select id from public.access_keys
                 where key_hash = public.hash_license_key('IMMU-TA00-0001'));

  begin
    update public.access_keys
       set key_hash = public.hash_license_key('OTHE-R000-0001')
     where id = v_key_id;
  exception when raise_exception or check_violation then
    v_denied := true;
  end;
  perform public.test_assert(v_denied, 'key_hash cannot be changed in place');

  update public.profiles set name = 'Trigger Owner Updated'
   where name = 'Trigger Owner'
  returning updated_at into v_updated;
  perform public.test_assert(
    v_updated >= now() - interval '5 seconds', 'updated_at trigger fired');

  v_uid := public.test_create_auth_user('overview-admin@example.test');
  insert into public.admin_roles(user_id, role) values (v_uid, 'superadmin');

  perform public.test_as_role('authenticated', v_uid);
  v_created := public.admin_create_access_key(null, null, 'Admin Generated', 'active', 1);
  perform public.test_assert(
    (v_created->>'key') ~ '^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$',
    'admin_create_access_key generates properly formatted key');
  perform public.test_assert(
    exists (select 1 from public.access_keys
             where id = (v_created->>'id')::bigint
               and key_hash = public.hash_license_key(v_created->>'key')),
    'generated key stored hashed only');

  v_denied := false;
  begin
    perform public.admin_set_setting('scrap_api_key', 'leaked');
  exception when others then
    v_denied := true;
  end;
  perform public.test_assert(v_denied, 'admin cannot write Vault-only secrets via SQL');

  v_denied := false;
  begin
    perform public.admin_set_setting('nonexistent_setting', 'Test tagline');
  exception when others then
    v_denied := true;
  end;
  perform public.test_assert(v_denied, 'admin cannot set unknown setting (must fail)');

  v_denied := false;
  begin
    perform public.admin_set_setting('brand_name', 'Test tagline');
  exception when raise_exception then
    v_denied := true;
  end;
  perform public.test_assert(not v_denied, 'admin can update public setting');
  perform public.test_assert(
    (select value from public.app_settings where key = 'brand_name') = 'Test tagline',
    'admin_set_setting persisted');

  reset role;
  v_created := public.admin_overview();
  perform public.test_assert(
    jsonb_typeof(v_created->'top_keys') = 'array', 'admin_overview returns top_keys');
  perform public.test_assert(
    jsonb_typeof(v_created->'recent_logs') = 'array', 'admin_overview returns recent_logs');
  perform public.test_assert(
    (v_created->'stats'->>'keys')::int >= 1, 'admin_overview returns stats');
end $$;

rollback;
