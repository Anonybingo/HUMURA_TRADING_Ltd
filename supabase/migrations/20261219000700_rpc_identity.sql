-- =============================================================================
-- 20261219000700_rpc_identity.sql
-- Identity & access RPCs. Every function: SECURITY DEFINER, search_path = '',
-- schema-qualified, validates the caller itself, explicit GRANT EXECUTE.
-- Error convention: message = stable HM_* code, SQLSTATE 42501 (forbidden / MFA),
-- 28000 (unauthenticated), 22023 (invalid input, detail = 'field:<name>'),
-- 55000 (invalid state).
-- =============================================================================

-- ------------------------------------------------------------ internal guards
create function public._require_role(p_roles public.app_role[])
returns uuid
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'HM_UNAUTHENTICATED' using errcode = '28000';
  end if;
  -- role first: a client calling a staff function is simply forbidden; only a permitted staff
  -- member who has not completed MFA is told to step up (the role lookup does not depend on aal)
  if not public.has_any_role(p_roles) then
    raise exception 'HM_FORBIDDEN' using errcode = '42501';
  end if;
  if not public.is_aal2() then
    raise exception 'HM_MFA_REQUIRED' using errcode = '42501';
  end if;
  return v_uid;
end
$$;

create function public._require_service()
returns void
language plpgsql stable
set search_path = ''
as $$
begin
  if coalesce((select auth.role()), '') <> 'service_role' then
    raise exception 'HM_FORBIDDEN' using errcode = '42501';
  end if;
end
$$;

-- Always raises. Deliberately VOLATILE: an IMMUTABLE function may be constant-folded by the planner,
-- which would raise at planning time instead of when the validation branch is actually reached.
create function public._invalid(p_field text)
returns void
language plpgsql volatile
set search_path = ''
as $$
begin
  raise exception 'HM_INVALID_INPUT' using errcode = '22023', detail = 'field:' || p_field;
end
$$;

create function public._setting_text(p_key text, p_default text)
returns text
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select trim(both '"' from value::text) from public.app_settings where key = p_key), p_default)
$$;

create function public._setting_int(p_key text, p_default integer)
returns integer
language sql stable security definer
set search_path = ''
as $$
  select coalesce((select (value #>> '{}')::integer from public.app_settings where key = p_key), p_default)
$$;

-- ----------------------------------------------------- customer code generator
-- 31 unambiguous characters (no 0 O 1 I L): 31^6 = 887,503,681 codes.
create function public.generate_customer_code()
returns text
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  c_alphabet constant text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  v_code text;
  i      integer;
begin
  perform public._require_role(array['super_admin']::public.app_role[]);
  for i in 1..20 loop
    v_code := 'HMR-' || public._random_string(c_alphabet, 4) || '-' || public._random_string(c_alphabet, 2);
    if not exists (select 1 from public.profiles where customer_code = v_code) then
      return v_code;
    end if;
  end loop;
  raise exception 'HM_CODE_EXHAUSTED' using errcode = '55000';
end
$$;

-- ------------------------------------------------------ submit_client_onboarding
create function public.submit_client_onboarding(p_payload jsonb)
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_uid     uuid := (select auth.uid());
  v_profile public.profiles;
  b         jsonb := p_payload -> 'business';
  v_tier    public.buyer_tier;
  v_entity  public.entity_type;
  v_name    text;
  v_phone   text;
  v_email   text;
  v_locale  text;
  v_version text;
  v_weekly  numeric;
  v_cert    text;
  v_license text;
  v_tin     text;
  v_zone    uuid;
  v_meats   uuid[];
  v_plates  text[];
  v_cold    public.cold_storage_type;
  v_trans   public.transport_type;
  v_handl   public.handling_pref;
begin
  if v_uid is null then
    raise exception 'HM_UNAUTHENTICATED' using errcode = '28000';
  end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' or octet_length(p_payload::text) > 20000
     or b is null or jsonb_typeof(b) <> 'object' then
    perform public._invalid('payload');
  end if;

  select * into v_profile from public.profiles where id = v_uid for update;
  if not found or v_profile.role <> 'client' then
    raise exception 'HM_FORBIDDEN' using errcode = '42501';
  end if;
  if v_profile.account_status not in ('incomplete_profile', 'rejected') then
    raise exception 'HM_INVALID_STATE' using errcode = '55000';
  end if;

  -- consent (Law N° 058/2021): explicit, versioned, timestamped
  v_version := p_payload -> 'consent' ->> 'version';
  if coalesce((p_payload -> 'consent' ->> 'accepted')::boolean, false) is not true
     or v_version is distinct from public._setting_text('privacy.notice_version', '') then
    perform public._invalid('consent');
  end if;

  v_tier := (p_payload ->> 'buyer_tier')::public.buyer_tier;
  if v_tier is null then perform public._invalid('buyer_tier'); end if;

  v_name := btrim(p_payload ->> 'full_name');
  if v_name is null or char_length(v_name) not between 2 and 120 then perform public._invalid('full_name'); end if;

  v_locale := coalesce(p_payload ->> 'preferred_locale', 'en');
  if v_locale not in ('en', 'rw', 'fr') then perform public._invalid('preferred_locale'); end if;

  v_phone := public._normalize_auth_phone(p_payload ->> 'phone');
  if v_profile.phone is null and v_phone is null then perform public._invalid('phone'); end if;

  v_email := nullif(lower(btrim(p_payload ->> 'contact_email')), '');
  if v_profile.email is null and v_email is null then perform public._invalid('contact_email'); end if;

  v_entity := coalesce((b ->> 'entity_type')::public.entity_type,
                       case v_tier when 'retail' then 'individual_shop'
                                   when 'wholesale' then 'company_ltd'
                                   else 'institution' end::public.entity_type);
  v_tin     := nullif(btrim(b ->> 'tin_number'), '');
  v_cert    := nullif(b ->> 'rdb_or_rca_cert_path', '');
  v_license := nullif(b ->> 'business_license_path', '');
  v_weekly  := (b ->> 'estimated_weekly_kg')::numeric;
  v_cold    := (b ->> 'cold_storage_type')::public.cold_storage_type;
  v_trans   := (b ->> 'transport_type')::public.transport_type;
  v_handl   := coalesce((b ->> 'handling_pref')::public.handling_pref, 'any');
  v_zone    := (b ->> 'preferred_zone_id')::uuid;
  v_plates  := coalesce(array(select upper(btrim(x)) from jsonb_array_elements_text(b -> 'vehicle_plates') x), '{}');
  v_meats   := coalesce(array(select x::uuid from jsonb_array_elements_text(b -> 'preferred_meat_type_ids') x), '{}');

  if v_weekly is null or v_weekly < 1 then perform public._invalid('estimated_weekly_kg'); end if;
  if v_zone is not null and not exists (select 1 from public.delivery_zones where id = v_zone and is_active) then
    perform public._invalid('preferred_zone_id');
  end if;
  if cardinality(v_meats) > 0 and (select count(*) from public.meat_types
                                    where id = any (v_meats) and is_active) <> cardinality(v_meats) then
    perform public._invalid('preferred_meat_type_ids');
  end if;

  -- role-specific requirements
  if v_tier = 'retail' then
    if coalesce(char_length(btrim(b ->> 'trading_name')), 0) < 2 then perform public._invalid('trading_name'); end if;
    if nullif(btrim(b ->> 'district'), '') is null then perform public._invalid('district'); end if;
    if nullif(btrim(b ->> 'sector'), '') is null then perform public._invalid('sector'); end if;
    if nullif(btrim(b ->> 'cell'), '') is null then perform public._invalid('cell'); end if;
    if v_cold is null then perform public._invalid('cold_storage_type'); end if;
  elsif v_tier = 'wholesale' then
    if v_entity not in ('company_ltd', 'cooperative', 'sole_trader') then perform public._invalid('entity_type'); end if;
    if coalesce(char_length(btrim(b ->> 'legal_name')), 0) < 2 then perform public._invalid('legal_name'); end if;
    if v_tin is null then perform public._invalid('tin_number'); end if;
    if v_cert is null then perform public._invalid('rdb_or_rca_cert_path'); end if;
    if coalesce(char_length(btrim(b ->> 'authorized_rep_name')), 0) < 2 then perform public._invalid('authorized_rep_name'); end if;
    if nullif(btrim(b ->> 'authorized_rep_title'), '') is null then perform public._invalid('authorized_rep_title'); end if;
    if nullif(btrim(b ->> 'district'), '') is null then perform public._invalid('district'); end if;
    if nullif(btrim(b ->> 'sector'), '') is null then perform public._invalid('sector'); end if;
    if nullif(btrim(b ->> 'cell'), '') is null then perform public._invalid('cell'); end if;
    if public._normalize_auth_phone(b ->> 'secondary_phone') is null then perform public._invalid('secondary_phone'); end if;
    if nullif(btrim(b ->> 'billing_email'), '') is null then perform public._invalid('billing_email'); end if;
    if v_trans is null then perform public._invalid('transport_type'); end if;
  else -- hospitality
    if coalesce(char_length(btrim(b ->> 'trading_name')), 0) < 2 then perform public._invalid('trading_name'); end if;
    if v_tin is null then perform public._invalid('tin_number'); end if;
    if v_license is null then perform public._invalid('business_license_path'); end if;
    if coalesce(char_length(btrim(b ->> 'authorized_rep_name')), 0) < 2 then perform public._invalid('authorized_rep_name'); end if;
    if nullif(btrim(b ->> 'district'), '') is null then perform public._invalid('district'); end if;
    if nullif(btrim(b ->> 'sector'), '') is null then perform public._invalid('sector'); end if;
    if nullif(btrim(b ->> 'delivery_window_pref'), '') is null then perform public._invalid('delivery_window_pref'); end if;
  end if;

  -- uploaded documents must really exist in the private bucket (written by the server upload route)
  if v_cert is not null and not exists (select 1 from storage.objects where bucket_id = 'documents' and name = v_cert) then
    perform public._invalid('rdb_or_rca_cert_path');
  end if;
  if v_license is not null and not exists (select 1 from storage.objects where bucket_id = 'documents' and name = v_license) then
    perform public._invalid('business_license_path');
  end if;

  insert into public.business_profiles as bp (
    profile_id, entity_type, legal_name, trading_name, tin_number, rdb_or_rca_cert_path, business_license_path,
    authorized_rep_name, authorized_rep_title, secondary_phone, billing_email, district, sector, cell,
    address_landmark, operating_hours, cold_storage_type, transport_type, vehicle_plates, preferred_zone_id,
    delivery_window_pref, estimated_weekly_kg, preferred_meat_type_ids, handling_pref)
  values (
    v_uid, v_entity, nullif(btrim(b ->> 'legal_name'), ''), nullif(btrim(b ->> 'trading_name'), ''), v_tin, v_cert, v_license,
    nullif(btrim(b ->> 'authorized_rep_name'), ''), nullif(btrim(b ->> 'authorized_rep_title'), ''),
    public._normalize_auth_phone(b ->> 'secondary_phone'), nullif(lower(btrim(b ->> 'billing_email')), ''),
    nullif(btrim(b ->> 'district'), ''), nullif(btrim(b ->> 'sector'), ''), nullif(btrim(b ->> 'cell'), ''),
    nullif(btrim(b ->> 'address_landmark'), ''), nullif(btrim(b ->> 'operating_hours'), ''),
    v_cold, v_trans, v_plates, v_zone, nullif(btrim(b ->> 'delivery_window_pref'), ''), v_weekly, v_meats, v_handl)
  on conflict (profile_id) do update set
    entity_type = excluded.entity_type, legal_name = excluded.legal_name, trading_name = excluded.trading_name,
    tin_number = excluded.tin_number, rdb_or_rca_cert_path = excluded.rdb_or_rca_cert_path,
    business_license_path = excluded.business_license_path, authorized_rep_name = excluded.authorized_rep_name,
    authorized_rep_title = excluded.authorized_rep_title, secondary_phone = excluded.secondary_phone,
    billing_email = excluded.billing_email, district = excluded.district, sector = excluded.sector,
    cell = excluded.cell, address_landmark = excluded.address_landmark, operating_hours = excluded.operating_hours,
    cold_storage_type = excluded.cold_storage_type, transport_type = excluded.transport_type,
    vehicle_plates = excluded.vehicle_plates, preferred_zone_id = excluded.preferred_zone_id,
    delivery_window_pref = excluded.delivery_window_pref, estimated_weekly_kg = excluded.estimated_weekly_kg,
    preferred_meat_type_ids = excluded.preferred_meat_type_ids, handling_pref = excluded.handling_pref;

  update public.profiles
     set full_name = v_name,
         phone = coalesce(phone, v_phone),            -- a verified OTP phone is never overwritten
         email = coalesce(email, v_email),
         preferred_locale = v_locale,
         avatar_url = coalesce(nullif(p_payload ->> 'avatar_path', ''), avatar_url),
         requested_buyer_tier = v_tier,
         account_status = 'pending_approval',
         onboarding_completed_at = now(),
         consent_privacy_at = now(),
         consent_privacy_version = v_version,
         rejection_reason = null
   where id = v_uid;

  return jsonb_build_object('status', 'pending_approval', 'requested_buyer_tier', v_tier);
end
$$;

-- --------------------------------------------------------------- approve_client
-- The ECDSA signature is produced by the app server (the private key never touches the
-- database). This function atomically validates, stores the code + signature and activates.
create function public.approve_client(
  p_profile_id   uuid,
  p_buyer_tier   public.buyer_tier,
  p_customer_code text default null,
  p_qr_key_id    text default null,
  p_qr_signature text default null
)
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_admin   uuid := public._require_role(array['super_admin']::public.app_role[]);
  v_p       public.profiles;
  v_bp      public.business_profiles;
  v_code    text;
  v_kid     text;
  v_sig     text;
begin
  select * into v_p from public.profiles where id = p_profile_id for update;
  if not found or v_p.role <> 'client' then
    raise exception 'HM_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_p.id = v_admin then
    raise exception 'HM_FORBIDDEN' using errcode = '42501';
  end if;
  if v_p.account_status <> 'pending_approval' then
    raise exception 'HM_INVALID_STATE' using errcode = '55000';
  end if;

  select * into v_bp from public.business_profiles where profile_id = p_profile_id;
  if not found then
    raise exception 'HM_INVALID_STATE' using errcode = '55000', detail = 'business_profile_missing';
  end if;
  if p_buyer_tier in ('wholesale', 'hospitality') and v_bp.tin_number is null then
    perform public._invalid('tin_number');
  end if;
  if p_buyer_tier = 'wholesale' and v_bp.rdb_or_rca_cert_path is null then
    perform public._invalid('rdb_or_rca_cert_path');
  end if;
  if p_buyer_tier = 'hospitality' and v_bp.business_license_path is null then
    perform public._invalid('business_license_path');
  end if;

  if v_p.customer_code is not null then
    -- re-approval after a sensitive change keeps the same pass
    if p_customer_code is not null and p_customer_code <> v_p.customer_code then
      perform public._invalid('customer_code');
    end if;
    v_code := v_p.customer_code; v_kid := v_p.qr_key_id; v_sig := v_p.qr_signature;
  else
    v_code := p_customer_code; v_kid := p_qr_key_id; v_sig := p_qr_signature;
    if v_code is null or v_kid is null or v_sig is null then perform public._invalid('qr_signature'); end if;
  end if;

  begin
    update public.profiles
       set account_status = 'approved', buyer_tier = p_buyer_tier, customer_code = v_code,
           qr_key_id = v_kid, qr_signature = v_sig, approved_by = v_admin, approved_at = now(),
           rejection_reason = null
     where id = p_profile_id;
  exception
    when unique_violation then
      raise exception 'HM_CODE_COLLISION' using errcode = '23505';
    when check_violation then
      perform public._invalid('customer_code');
  end;

  insert into public.notifications (user_id, title, body)
  values (p_profile_id, 'account_approved', 'Your HUMURA account is approved. Your Factory Pass is now active.');

  return jsonb_build_object('profile_id', p_profile_id, 'customer_code', v_code,
                            'buyer_tier', p_buyer_tier, 'status', 'approved');
end
$$;

-- ------------------------------------------------------------- set_client_status
create function public.set_client_status(p_profile_id uuid, p_action text, p_reason text default null)
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_admin uuid := public._require_role(array['super_admin']::public.app_role[]);
  v_p     public.profiles;
  v_new   public.account_status;
begin
  select * into v_p from public.profiles where id = p_profile_id for update;
  if not found or v_p.role <> 'client' then
    raise exception 'HM_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_p.id = v_admin then
    raise exception 'HM_FORBIDDEN' using errcode = '42501';
  end if;

  if p_action = 'reject' then
    if v_p.account_status <> 'pending_approval' then raise exception 'HM_INVALID_STATE' using errcode = '55000'; end if;
    v_new := 'rejected';
  elsif p_action = 'suspend' then
    if v_p.account_status not in ('approved', 'pending_approval') then raise exception 'HM_INVALID_STATE' using errcode = '55000'; end if;
    v_new := 'suspended';
  elsif p_action = 'reactivate' then
    if v_p.account_status <> 'suspended' then raise exception 'HM_INVALID_STATE' using errcode = '55000'; end if;
    v_new := case when v_p.customer_code is not null then 'approved' else 'pending_approval' end;
  else
    perform public._invalid('action');
  end if;

  if p_action in ('reject', 'suspend') and coalesce(char_length(btrim(p_reason)), 0) < 3 then
    perform public._invalid('reason');
  end if;

  update public.profiles
     set account_status = v_new,
         rejection_reason = case when p_action = 'reactivate' then null else left(btrim(p_reason), 500) end
   where id = p_profile_id;

  insert into public.notifications (user_id, title, body)
  values (p_profile_id, 'account_' || v_new::text, coalesce(left(btrim(p_reason), 500), ''));

  return jsonb_build_object('profile_id', p_profile_id, 'status', v_new);
end
$$;

-- -------------------------------------------------------------- set_staff_role
create function public.set_staff_role(p_profile_id uuid, p_role public.app_role)
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_admin uuid := public._require_role(array['super_admin']::public.app_role[]);
  v_p     public.profiles;
begin
  select * into v_p from public.profiles where id = p_profile_id for update;
  if not found then
    raise exception 'HM_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_p.id = v_admin then
    raise exception 'HM_FORBIDDEN' using errcode = '42501';        -- nobody edits their own role
  end if;
  if v_p.role = 'super_admin' and p_role <> 'super_admin'
     and (select count(*) from public.profiles where role = 'super_admin' and account_status = 'approved') <= 1 then
    raise exception 'HM_LAST_SUPER_ADMIN' using errcode = '55000';
  end if;

  if p_role = 'client' then
    update public.profiles
       set role = 'client', account_status = 'incomplete_profile', approved_by = null, approved_at = null
     where id = p_profile_id;
  else
    update public.profiles
       set role = p_role, account_status = 'approved', buyer_tier = null, requested_buyer_tier = null,
           customer_code = null, qr_key_id = null, qr_signature = null,
           approved_by = v_admin, approved_at = now(), rejection_reason = null
     where id = p_profile_id;
  end if;
  return jsonb_build_object('profile_id', p_profile_id, 'role', p_role);
end
$$;

-- ------------------------------------------------------------------ gate devices
create function public.register_gate_device(p_label text)
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_admin uuid := public._require_role(array['super_admin']::public.app_role[]);
  v_token text := encode(extensions.gen_random_bytes(32), 'hex');
  v_id    uuid;
begin
  if coalesce(char_length(btrim(p_label)), 0) not between 2 and 80 then perform public._invalid('device_label'); end if;
  insert into public.gate_devices (device_label, device_fingerprint_hash, registered_by)
  values (btrim(p_label), encode(extensions.digest(v_token, 'sha256'), 'hex'), v_admin)
  returning id into v_id;
  -- the plaintext token is returned exactly once; only its SHA-256 is stored
  return jsonb_build_object('device_id', v_id, 'device_token', v_token);
end
$$;

create function public.revoke_gate_device(p_device_id uuid)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_admin uuid := public._require_role(array['super_admin']::public.app_role[]);
begin
  update public.gate_devices
     set status = 'revoked', revoked_at = now(), revoked_by = v_admin
   where id = p_device_id and status = 'active';
  if not found then
    raise exception 'HM_NOT_FOUND' using errcode = 'P0002';
  end if;
end
$$;

-- ----------------------------------------------------------------------- grants
revoke all on function
  public._require_role(public.app_role[]), public._require_service(), public._invalid(text),
  public._setting_text(text, text), public._setting_int(text, integer),
  public._next_counter(text, integer), public._random_string(text, integer), public._random_pin(),
  public._constant_time_eq(text, text), public._audit(text, text, text, jsonb, jsonb),
  public._audit_redact(text, jsonb),
  public._apply_stock_movement(uuid, public.movement_type, numeric, numeric, uuid, text, uuid)
  from public, anon, authenticated, service_role;

grant execute on function
  public.generate_customer_code(),
  public.submit_client_onboarding(jsonb),
  public.approve_client(uuid, public.buyer_tier, text, text, text),
  public.set_client_status(uuid, text, text),
  public.set_staff_role(uuid, public.app_role),
  public.register_gate_device(text),
  public.revoke_gate_device(uuid)
to authenticated;
