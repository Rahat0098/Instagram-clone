-- ============================================================================
-- Tests: RLS + authorization (rewritten for real PostgreSQL execution)
-- Anonymous isolation, cross-user isolation, admin authorization,
-- privilege escalation prevention. Runs rolled back.
-- ============================================================================

begin;

-- Fixtures (as postgres)
insert into public.app_settings(key, value, is_secret) values
  ('brand_name', 'ReelLens', false),
  ('scrap_api_key', 'test-only-secret-should-never-leak', true);

insert into public.profiles(name, status) values
  ('Customer A', 'active'),
  ('Customer B', 'active');

select public.test_assert(count(*) = 2, 'fixture profiles') from public.profiles;

-- Create confirmed auth users under the test-only role.
set local role reellens_tester;
do $$
begin
  perform public.test_create_auth_user('customer-a@example.test');
  perform public.test_create_auth_user('admin@example.test');
  perform public.test_create_auth_user('peer@example.test');
end $$;
reset role;

update public.profiles set auth_user_id =
  (select id from auth.users where email = 'customer-a@example.test')
where name = 'Customer A';

-- ---------------------------------------------------------------------------
-- 1. Anonymous clients: only public branding is readable.
-- ---------------------------------------------------------------------------
do $$
declare
  v_public text;
  v_secret_count integer;
  v_denied boolean := false;
begin
  reset role;
  perform public.test_as_role('anon');

  select value into v_public from public.app_settings where key = 'brand_name';
  perform public.test_assert(v_public = 'ReelLens', 'anon can read public branding');

  select count(*) into v_secret_count
    from public.app_settings where is_secret = true;
  perform public.test_assert(v_secret_count = 0, 'anon cannot see secret settings');

  v_denied := false;
  begin
    perform 1 from public.access_keys limit 1;
  exception when insufficient_privilege then
    v_denied := true;
  end;
  perform public.test_assert(v_denied, 'anon cannot read access_keys');

  v_denied := false;
  begin
    perform 1 from public.app_sessions limit 1;
  exception when insufficient_privilege then
    v_denied := true;
  end;
  perform public.test_assert(v_denied, 'anon cannot read app_sessions');

  v_denied := false;
  begin
    perform 1 from public.admin_roles limit 1;
  exception when insufficient_privilege then
    v_denied := true;
  end;
  perform public.test_assert(v_denied, 'anon cannot read admin_roles');

  v_denied := false;
  begin
    perform public.admin_overview();
  exception when insufficient_privilege or raise_exception then
    v_denied := true;
  end;
  perform public.test_assert(v_denied, 'anon cannot call admin_overview');
end $$;

-- ---------------------------------------------------------------------------
-- 2. Authenticated non-admin (a linked customer): cross-user isolation.
-- ---------------------------------------------------------------------------
do $$
declare
  v_uid uuid;
  v_visible integer;
  v_denied boolean := false;
begin
  reset role;
  select id into v_uid from auth.users where email = 'customer-a@example.test';
  perform public.test_as_role('authenticated', v_uid);

  select count(*) into v_visible from public.profiles;
  perform public.test_assert(v_visible = 1, 'linked customer sees only own profile');

  select count(*) into v_visible from public.access_keys;
  perform public.test_assert(v_visible = 0, 'customer cannot read access_keys');

  v_denied := false;
  begin
    perform 1 from public.app_sessions limit 1;
  exception when insufficient_privilege then
    v_denied := true;
  end;
  perform public.test_assert(v_denied, 'customer cannot read app_sessions');

  v_denied := false;
  begin
    perform public.admin_overview();
  exception when insufficient_privilege or raise_exception then
    v_denied := true;
  end;
  perform public.test_assert(v_denied, 'customer cannot call admin_overview');

  v_denied := false;
  begin
    insert into public.admin_roles(user_id, role) values (v_uid, 'superadmin');
  exception when insufficient_privilege or raise_exception then
    v_denied := true;
  end;
  perform public.test_assert(v_denied, 'customer cannot self-grant admin_roles');

  v_denied := false;
  begin
    perform public.grant_admin_role(v_uid, 'superadmin');
  exception when insufficient_privilege or raise_exception then
    v_denied := true;
  end;
  perform public.test_assert(v_denied, 'customer cannot call grant_admin_role');
end $$;

-- ---------------------------------------------------------------------------
-- 3. Admin bootstrap (service_role) + one-time enforcement.
-- ---------------------------------------------------------------------------
do $$
declare
  v_denied boolean := false;
  v_admin_uid uuid;
begin
  reset role;
  -- Unauthorized (authenticated) cannot bootstrap.
  select id into v_admin_uid from auth.users where email = 'admin@example.test';
  perform public.test_as_role('authenticated', v_admin_uid);
  v_denied := false;
  begin
    perform public.bootstrap_first_admin('admin@example.test');
  exception when insufficient_privilege or raise_exception then
    v_denied := true;
  end;
  perform public.test_assert(v_denied, 'authenticated cannot bootstrap first admin');

  reset role;
  perform public.test_as_role('service_role');
  perform public.bootstrap_first_admin('admin@example.test');

  select id into v_admin_uid from auth.users where email = 'admin@example.test';
  reset role;
  perform public.test_as_role('authenticated', v_admin_uid);
  perform public.test_assert(public.is_superadmin_role(),
    'bootstrap_first_admin creates superadmin');

  -- Second bootstrap is refused (C2).
  v_denied := false;
  begin
    perform public.bootstrap_first_admin('peer@example.test');
  exception when insufficient_privilege or raise_exception then
    v_denied := true;
  end;
  perform public.test_assert(v_denied, 'bootstrap_first_admin is one-time only');
end $$;

-- ---------------------------------------------------------------------------
-- 4. Superadmin delegates admin to a peer; peer cannot escalate.
-- ---------------------------------------------------------------------------
do $$
declare
  v_admin_uid uuid;
  v_peer_uid uuid;
  v_denied boolean := false;
begin
  reset role;
  select id into v_admin_uid from auth.users where email = 'admin@example.test';
  select id into v_peer_uid from auth.users where email = 'peer@example.test';

  perform public.test_as_role('authenticated', v_admin_uid);
  perform public.grant_admin_role(v_peer_uid, 'admin');

  reset role;
  perform public.test_as_role('authenticated', v_peer_uid);
  perform public.test_assert(public.is_admin_role(), 'delegated peer is admin');
  perform public.test_assert(not public.is_superadmin_role(),
    'delegated peer is not superadmin');

  v_denied := false;
  begin
    perform public.grant_admin_role(v_peer_uid, 'superadmin');
  exception when insufficient_privilege or raise_exception then
    v_denied := true;
  end;
  perform public.test_assert(v_denied, 'admin cannot grant superadmin to self');

  v_denied := false;
  begin
    insert into public.admin_roles(user_id, role) values (v_peer_uid, 'admin');
  exception when insufficient_privilege or raise_exception then
    v_denied := true;
  end;
  perform public.test_assert(v_denied, 'plain admin cannot insert admin_roles directly');
end $$;

rollback;
