-- =============================================================================
-- 20261231084512_phase3_account_self_service.sql
-- Phase 3 account rules:
--   1. An Auth update only mirrors the contact value it actually changed, so the
--      email a phone sign-up typed during onboarding is not wiped.
--   2. The pass photo can no longer be swapped directly by the user. It is set by
--      onboarding and by a reviewed change.
--   3. Approved clients change sensitive business details through a new review.
--   4. Approved clients edit delivery details themselves.
--   5. Reactivating a suspended client never approves unreviewed changes.
-- =============================================================================

-- ------------------------------------------------------------ 1. contact sync
create or replace function public.sync_auth_contact()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_email_changed boolean := nullif(lower(btrim(new.email)), '')
                             is distinct from nullif(lower(btrim(old.email)), '');
  v_phone_changed boolean := public._normalize_auth_phone(new.phone)
                             is distinct from public._normalize_auth_phone(old.phone);
begin
  if v_email_changed or v_phone_changed then
    update public.profiles
       set email = case when v_email_changed then nullif(lower(btrim(new.email)), '') else email end,
           phone = case when v_phone_changed then public._normalize_auth_phone(new.phone) else phone end
     where id = new.id;
  end if;
  return new;
end
$$;

-- ------------------------------------------------------------- 2. pass photo
-- The photo on a Factory Pass is what the gate compares against the person.
revoke update (avatar_url) on public.profiles from authenticated;

-- ---------------------------------------------------- 3. reviewed changes
create function public.request_business_review(p_payload jsonb)
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_p      public.profiles;
  v_bp     public.business_profiles;
  b        jsonb := p_payload -> 'business';
  v_avatar text := nullif(p_payload ->> 'avatar_path', '');
  v_changed boolean;
begin
  -- authorization first, before any argument is looked at
  if v_uid is null then
    raise exception 'HM_UNAUTHENTICATED' using errcode = '28000';
  end if;
  if not public.is_approved_client() then
    raise exception 'HM_FORBIDDEN' using errcode = '42501';
  end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' or b is null or jsonb_typeof(b) <> 'object' then
    perform public._invalid('payload');
  end if;

  select * into v_p from public.profiles where id = v_uid for update;
  if v_p.account_status <> 'approved' then          -- re-checked under the row lock
    raise exception 'HM_INVALID_STATE' using errcode = '55000';
  end if;
  select * into v_bp from public.business_profiles where profile_id = v_uid;
  if not found then
    raise exception 'HM_INVALID_STATE' using errcode = '55000', detail = 'business_profile_missing';
  end if;
  if v_avatar is not null and v_avatar is distinct from v_p.avatar_url
     and not exists (select 1 from storage.objects where bucket_id = 'avatars' and name = v_avatar) then
    perform public._invalid('avatar_path');
  end if;

  v_changed :=
       (p_payload ->> 'buyer_tier') is distinct from v_p.buyer_tier::text
    or (v_avatar is not null and v_avatar is distinct from v_p.avatar_url)
    or coalesce(b ->> 'entity_type', v_bp.entity_type::text) is distinct from v_bp.entity_type::text
    or nullif(btrim(b ->> 'legal_name'), '') is distinct from v_bp.legal_name
    or nullif(btrim(b ->> 'trading_name'), '') is distinct from v_bp.trading_name
    or nullif(btrim(b ->> 'tin_number'), '') is distinct from v_bp.tin_number
    or nullif(btrim(b ->> 'authorized_rep_name'), '') is distinct from v_bp.authorized_rep_name
    or nullif(b ->> 'rdb_or_rca_cert_path', '') is distinct from v_bp.rdb_or_rca_cert_path
    or nullif(b ->> 'business_license_path', '') is distinct from v_bp.business_license_path;
  if not v_changed then
    raise exception 'HM_NOTHING_TO_REVIEW' using errcode = '55000';
  end if;

  -- Re-open the application and submit it through the same validation as a first
  -- application. Both happen in this transaction, so a rejected field changes nothing.
  -- The customer code and pass signature are kept; approval re-activates them.
  update public.profiles set account_status = 'incomplete_profile' where id = v_uid;
  return public.submit_client_onboarding(p_payload);
end
$$;

-- --------------------------------------------- 4. self-service delivery details
create function public.update_my_delivery_details(p_payload jsonb)
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_p      public.profiles;
  v_bp     public.business_profiles;
  v_tier   public.buyer_tier;
  v_weekly numeric;
  v_zone   uuid;
  v_meats  uuid[];
  v_plates text[];
  v_cold   public.cold_storage_type;
  v_trans  public.transport_type;
  v_handl  public.handling_pref;
  v_phone  text;
  v_bill   text;
begin
  if v_uid is null then
    raise exception 'HM_UNAUTHENTICATED' using errcode = '28000';
  end if;
  if not public.is_approved_client() then
    raise exception 'HM_FORBIDDEN' using errcode = '42501';
  end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' or octet_length(p_payload::text) > 10000 then
    perform public._invalid('payload');
  end if;

  select * into v_p from public.profiles where id = v_uid for update;
  if v_p.account_status <> 'approved' then          -- re-checked under the row lock
    raise exception 'HM_INVALID_STATE' using errcode = '55000';
  end if;
  select * into v_bp from public.business_profiles where profile_id = v_uid for update;
  if not found then
    raise exception 'HM_INVALID_STATE' using errcode = '55000', detail = 'business_profile_missing';
  end if;
  v_tier := coalesce(v_p.buyer_tier, v_p.requested_buyer_tier);

  v_weekly := (p_payload ->> 'estimated_weekly_kg')::numeric;
  v_cold   := (p_payload ->> 'cold_storage_type')::public.cold_storage_type;
  v_trans  := (p_payload ->> 'transport_type')::public.transport_type;
  v_handl  := coalesce((p_payload ->> 'handling_pref')::public.handling_pref, 'any');
  v_zone   := (p_payload ->> 'preferred_zone_id')::uuid;
  v_plates := coalesce(array(select upper(btrim(x)) from jsonb_array_elements_text(p_payload -> 'vehicle_plates') x), '{}');
  v_meats  := coalesce(array(select x::uuid from jsonb_array_elements_text(p_payload -> 'preferred_meat_type_ids') x), '{}');
  v_phone  := public._normalize_auth_phone(p_payload ->> 'secondary_phone');
  v_bill   := nullif(lower(btrim(p_payload ->> 'billing_email')), '');

  if v_weekly is null or v_weekly < 1 then perform public._invalid('estimated_weekly_kg'); end if;
  if v_zone is not null and not exists (select 1 from public.delivery_zones where id = v_zone and is_active) then
    perform public._invalid('preferred_zone_id');
  end if;
  if cardinality(v_meats) > 0 and (select count(*) from public.meat_types
                                    where id = any (v_meats) and is_active) <> cardinality(v_meats) then
    perform public._invalid('preferred_meat_type_ids');
  end if;
  if nullif(btrim(p_payload ->> 'district'), '') is null then perform public._invalid('district'); end if;
  if nullif(btrim(p_payload ->> 'sector'), '') is null then perform public._invalid('sector'); end if;
  if v_tier in ('retail', 'wholesale') and nullif(btrim(p_payload ->> 'cell'), '') is null then
    perform public._invalid('cell');
  end if;
  if v_tier = 'retail' and v_cold is null then perform public._invalid('cold_storage_type'); end if;
  if v_tier = 'wholesale' then
    if v_phone is null then perform public._invalid('secondary_phone'); end if;
    if v_bill is null then perform public._invalid('billing_email'); end if;
    if v_trans is null then perform public._invalid('transport_type'); end if;
  end if;
  if v_tier = 'hospitality' and nullif(btrim(p_payload ->> 'delivery_window_pref'), '') is null then
    perform public._invalid('delivery_window_pref');
  end if;

  update public.business_profiles
     set district = nullif(btrim(p_payload ->> 'district'), ''),
         sector = nullif(btrim(p_payload ->> 'sector'), ''),
         cell = nullif(btrim(p_payload ->> 'cell'), ''),
         address_landmark = nullif(btrim(p_payload ->> 'address_landmark'), ''),
         operating_hours = nullif(btrim(p_payload ->> 'operating_hours'), ''),
         delivery_window_pref = nullif(btrim(p_payload ->> 'delivery_window_pref'), ''),
         cold_storage_type = v_cold,
         transport_type = v_trans,
         vehicle_plates = v_plates,
         preferred_zone_id = v_zone,
         estimated_weekly_kg = v_weekly,
         preferred_meat_type_ids = v_meats,
         handling_pref = v_handl,
         secondary_phone = v_phone,
         billing_email = v_bill
   where profile_id = v_uid;

  return jsonb_build_object('status', v_p.account_status);
end
$$;

-- ----------------------------------------------------------- 5. reactivation
create or replace function public.set_client_status(p_profile_id uuid, p_action text, p_reason text default null)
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
    -- Approved again only if nothing was submitted since the last approval.
    v_new := case
      when v_p.customer_code is not null
           and (v_p.onboarding_completed_at is null or v_p.approved_at >= v_p.onboarding_completed_at)
      then 'approved' else 'pending_approval' end;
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

-- ----------------------------------------------------------------------- grants
revoke all on function public.request_business_review(jsonb), public.update_my_delivery_details(jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.request_business_review(jsonb), public.update_my_delivery_details(jsonb)
  to authenticated;
