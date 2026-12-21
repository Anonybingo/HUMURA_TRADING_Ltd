-- =============================================================================
-- 20261219000900_rpc_pin_gate.sql
-- Delivery / pickup PIN (salted bcrypt, constant-time compare, 5-attempt lockout)
-- and the gate verdict RPC. Wrong PINs RETURN a result code instead of raising so
-- the failed-attempt counter is committed (a raised exception would roll it back).
-- =============================================================================

-- A gate call must come from an enrolled, non-revoked device (token hashed with SHA-256).
create function public._active_device_id(p_token text)
returns uuid
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_token is null or char_length(p_token) < 32 or char_length(p_token) > 200 then
    raise exception 'HM_DEVICE_NOT_AUTHORIZED' using errcode = '42501';
  end if;
  select id into v_id from public.gate_devices
   where device_fingerprint_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
     and status = 'active';
  if v_id is null then
    raise exception 'HM_DEVICE_NOT_AUTHORIZED' using errcode = '42501';
  end if;
  return v_id;
end
$$;

-- --------------------------------------------------------------- issue / unlock
create function public.issue_delivery_pin(p_order_id uuid)
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  o     public.orders;
  v_pin text;
begin
  if v_uid is null then raise exception 'HM_UNAUTHENTICATED' using errcode = '28000'; end if;
  if not public.is_approved_client() then raise exception 'HM_FORBIDDEN' using errcode = '42501'; end if;
  select * into o from public.orders where id = p_order_id and client_id = v_uid for update;
  if not found then raise exception 'HM_NOT_FOUND' using errcode = 'P0002'; end if;
  if o.order_status not in ('confirmed', 'preparing', 'packed_weighed', 'ready_for_pickup', 'out_for_delivery') then
    raise exception 'HM_INVALID_STATE' using errcode = '55000';
  end if;
  if o.delivery_pin_locked_at is not null then
    raise exception 'HM_PIN_LOCKED' using errcode = '55000';
  end if;
  v_pin := public._random_pin();
  insert into public.order_pin_secrets (order_id, pin_hash)
  values (o.id, extensions.crypt(v_pin, extensions.gen_salt('bf', 10)))
  on conflict (order_id) do update set pin_hash = excluded.pin_hash, created_at = now();
  update public.orders
     set delivery_pin_issued_at = now(), delivery_pin_failed_attempts = 0
   where id = o.id;
  -- plaintext leaves the database exactly once; re-issuing invalidates the previous PIN
  return jsonb_build_object('pin', v_pin, 'delivery_number', o.delivery_number);
end
$$;

create function public.unlock_delivery_pin(p_order_id uuid, p_note text default null)
returns void
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_actor uuid := public._require_role(array['super_admin', 'dispatcher']::public.app_role[]);
  o       public.orders;
begin
  select * into o from public.orders where id = p_order_id for update;
  if not found then raise exception 'HM_NOT_FOUND' using errcode = 'P0002'; end if;
  if o.delivery_pin_locked_at is null then raise exception 'HM_INVALID_STATE' using errcode = '55000'; end if;
  -- dropping the hash forces the client to issue a fresh PIN
  delete from public.order_pin_secrets where order_id = o.id;
  update public.orders
     set delivery_pin_locked_at = null, delivery_pin_failed_attempts = 0, delivery_pin_issued_at = null
   where id = o.id;
  perform public._audit('pin_unlocked', 'orders', o.id::text, null,
                        jsonb_build_object('by', v_actor, 'note', left(p_note, 300)));
  insert into public.notifications (user_id, title, body)
  values (o.client_id, 'delivery_pin_reset', o.delivery_number);
end
$$;

-- ------------------------------------------------------------- verify_delivery_pin
create function public.verify_delivery_pin(p_delivery_number text, p_pin text, p_device_token text default null)
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_actor    uuid := public._require_role(array['gate_officer', 'dispatcher', 'super_admin']::public.app_role[]);
  v_role     public.app_role := public.current_staff_role();
  v_num      text := upper(btrim(p_delivery_number));
  v_max      integer := public._setting_int('delivery_pin.max_attempts', 5);
  v_device   uuid;
  o          public.orders;
  v_hash     text;
  v_ok       boolean;
  v_attempts integer;
begin
  if v_num is null or v_num !~ '^HMR-DEL-[0-9]{4}-[0-9]{5,}$' then perform public._invalid('delivery_number'); end if;
  if p_pin is null or p_pin !~ '^[0-9]{6}$' then perform public._invalid('pin'); end if;
  if v_role = 'gate_officer' then
    v_device := public._active_device_id(p_device_token);
  end if;

  select * into o from public.orders where delivery_number = v_num for update;
  if not found then
    return jsonb_build_object('result', 'not_found');
  end if;
  -- least privilege: gate staff complete factory pickups, dispatchers complete deliveries
  if (v_role = 'gate_officer' and o.fulfillment_type <> 'factory_pickup')
     or (v_role = 'dispatcher' and o.fulfillment_type <> 'delivery') then
    return jsonb_build_object('result', 'wrong_channel');
  end if;
  if o.delivery_pin_locked_at is not null then
    return jsonb_build_object('result', 'locked');
  end if;
  select s.pin_hash into v_hash from public.order_pin_secrets s where s.order_id = o.id;
  if v_hash is null then
    return jsonb_build_object('result', 'pin_not_issued');
  end if;
  if o.order_status not in ('ready_for_pickup', 'out_for_delivery') then
    return jsonb_build_object('result', 'invalid_state');
  end if;

  v_ok := public._constant_time_eq(extensions.crypt(p_pin, v_hash), v_hash);
  if v_ok then
    update public.orders set order_status = 'delivered', delivery_pin_failed_attempts = 0 where id = o.id;
    if v_device is not null then
      insert into public.gate_logs (client_id, device_id, code_entered, order_id, direction, result,
                                    verification_method, note, scanned_by, synced_at)
      values (o.client_id, v_device, o.delivery_number, o.id, 'exit', 'verified', 'manual_code',
              'pickup PIN verified', v_actor, now());
    end if;
    perform public._audit('pin_verified', 'orders', o.id::text, null, jsonb_build_object('delivery_number', v_num));
    return jsonb_build_object('result', 'ok');
  end if;

  v_attempts := o.delivery_pin_failed_attempts + 1;
  if v_attempts >= v_max then
    update public.orders
       set delivery_pin_failed_attempts = v_attempts, delivery_pin_locked_at = now()
     where id = o.id;
    perform public._audit('pin_locked', 'orders', o.id::text, null,
                          jsonb_build_object('delivery_number', v_num, 'attempts', v_attempts));
    insert into public.notifications (user_id, title, body)
    select p.id, 'delivery_pin_locked', v_num
      from public.profiles p
     where p.role in ('super_admin', 'dispatcher') and p.account_status = 'approved';
    return jsonb_build_object('result', 'locked');
  end if;
  update public.orders set delivery_pin_failed_attempts = v_attempts where id = o.id;
  return jsonb_build_object('result', 'wrong_pin', 'attempts_left', v_max - v_attempts);
end
$$;

-- ---------------------------------------------------------------- verify_gate_code
-- Returns a minimal DTO (never TIN, address, phone, email or document paths).
create function public.verify_gate_code(
  p_device_token  text,
  p_code          text,
  p_direction     public.gate_direction,
  p_method        public.gate_method default 'manual_code',
  p_vehicle_plate text default null,
  p_note          text default null
)
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_actor   uuid := public._require_role(array['gate_officer', 'super_admin']::public.app_role[]);
  v_device  uuid := public._active_device_id(p_device_token);
  v_code    text := upper(btrim(p_code));
  v_plate   text := nullif(upper(btrim(p_vehicle_plate)), '');
  v_p       public.profiles;
  v_bp      public.business_profiles;
  v_res     public.gate_result;
  v_pickups jsonb := '[]'::jsonb;
  v_burst   integer;
begin
  if p_method = 'offline_sync' then perform public._invalid('method'); end if;
  if v_plate is not null and v_plate !~ '^[A-Z0-9][A-Z0-9 -]{1,10}[A-Z0-9]$' then perform public._invalid('vehicle_plate'); end if;

  select count(*) into v_burst from public.gate_logs
   where device_id = v_device and result = 'invalid' and scanned_at > now() - interval '1 minute';
  if v_burst >= public._setting_int('gate.invalid_burst_limit_per_minute', 20) then
    raise exception 'HM_RATE_LIMITED' using errcode = '54000';
  end if;

  if v_code ~ '^HMR-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{2}$' then
    select * into v_p from public.profiles where customer_code = v_code and role = 'client';
  end if;

  v_res := case
    when v_p.id is null then 'invalid'
    when v_p.account_status = 'approved' then 'verified'
    when v_p.account_status = 'pending_approval' then 'pending'
    else 'blocked' end;

  insert into public.gate_logs (client_id, device_id, code_entered, direction, result, verification_method,
                                vehicle_plate, note, scanned_by, synced_at)
  values (v_p.id, v_device, left(coalesce(v_code, ''), 40), p_direction, v_res, p_method,
          v_plate, left(p_note, 300), v_actor, now());
  update public.gate_devices set last_sync_at = now() where id = v_device;

  if v_res = 'invalid' then
    return jsonb_build_object('verdict', 'invalid');
  end if;

  select * into v_bp from public.business_profiles where profile_id = v_p.id;
  if v_res in ('verified', 'pending') then
    select coalesce(jsonb_agg(jsonb_build_object('delivery_number', x.delivery_number, 'order_number', x.order_number)), '[]'::jsonb)
      into v_pickups
      from (select o.delivery_number, o.order_number from public.orders o
             where o.client_id = v_p.id and o.fulfillment_type = 'factory_pickup'
               and o.order_status = 'ready_for_pickup'
             order by o.created_at limit 5) x;
  end if;

  return jsonb_build_object(
    'verdict', v_res,
    'display_name', coalesce(v_bp.trading_name, v_bp.legal_name, v_p.full_name),
    'tier', v_p.buyer_tier,
    'avatar_path', v_p.avatar_url,
    'plates', coalesce(to_jsonb(v_bp.vehicle_plates), '[]'::jsonb),
    'pickups', v_pickups);
end
$$;

revoke all on function public._active_device_id(text) from public, anon, authenticated, service_role;
grant execute on function
  public.issue_delivery_pin(uuid),
  public.unlock_delivery_pin(uuid, text),
  public.verify_delivery_pin(text, text, text),
  public.verify_gate_code(text, text, public.gate_direction, public.gate_method, text, text)
to authenticated;
