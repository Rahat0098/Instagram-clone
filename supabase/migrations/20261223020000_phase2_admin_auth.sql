-- ============================================================================
-- ReelLens Gateway — Phase 2: Supabase Auth admin helpers
-- Requires 0001..0005 + 20261223010000_phase_1_6_security_fixes.sql.
-- Admin login is individual Supabase Auth Email+Password (MFA-ready);
-- customer login remains License Key + Device Binding.
-- All functions SECURITY DEFINER with search_path = ''.
-- ============================================================================

-- Device unbind + session revocation using ONLY the opaque session token.
-- Avoids sending the plaintext license key from the browser on logout.
create or replace function public.logout_current_session(
  p_token text,
  p_ua_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_resolved jsonb := public.resolve_app_session(p_token, p_ua_hash);
  v_key_id bigint;
  v_fp text;
  v_unbound integer := 0;
  v_revoked integer := 0;
begin
  if not coalesce((v_resolved->>'valid')::boolean, false) then
    return jsonb_build_object('ok', true, 'unbound', 0, 'revoked', 0,
      'code', coalesce(v_resolved->>'code', 'invalid_session'));
  end if;
  v_key_id := (v_resolved->>'key_id')::bigint;
  v_fp := v_resolved->>'fingerprint';

  with d as (
    delete from public.devices
     where key_id = v_key_id and fingerprint = v_fp
    returning 1
  ) select count(*) into v_unbound from d;

  v_revoked := public._revoke_sessions_for_key(v_key_id, v_fp);
  perform public.log_app_usage(v_key_id, 'LOGOUT',
    '/api/logout-device', v_fp, null, 200, 'unbound=' || v_unbound);
  return jsonb_build_object('ok', true, 'unbound', v_unbound, 'revoked', v_revoked);
end;
$$;

-- Superadmin-only list of individual admin accounts for delegation UI.
-- No password hashes or secrets are ever returned.
create or replace function public.admin_list_roles()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rows jsonb;
begin
  if not public.is_superadmin_role() then
    raise exception 'superadmin privilege required' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(row_to_json(t) order by t.created_at asc), '[]'::jsonb)
    into v_rows
    from (
      select r.user_id, r.role, r.granted_by, r.created_at,
             u.email,
             (u.email_confirmed_at is not null) as email_confirmed,
             (u.banned_until is null or u.banned_until <= now()) as is_active
        from public.admin_roles r
        join auth.users u on u.id = r.user_id
    ) t;
  return v_rows;
end;
$$;

revoke all on function public.logout_current_session(text, text) from public;
revoke all on function public.admin_list_roles() from public;
grant execute on function public.logout_current_session(text, text) to service_role;
grant execute on function public.admin_list_roles() to authenticated;
