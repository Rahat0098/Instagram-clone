-- ============================================================================
-- ReelLens Gateway — Corrective migration (Phase 1.6 follow-up)
-- Fixes: admin_create_access_key random-key generation called
--   substr(v_alphabet, (v_b % 36) + 1, 1) with v_b bigint, which is not a
--   valid PostgreSQL substr signature (text, bigint, integer). Historical
--   files are NOT rewritten; this recreates only this function with
--   v_b integer (get_byte returns integer anyway).
-- ============================================================================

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
  v_b integer;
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
revoke all on function public.admin_create_access_key(text, uuid, text, text, integer, timestamptz, text) from public;

grant execute on function public.admin_create_access_key(text, uuid, text, text, integer, timestamptz, text) to authenticated;
