-- =============================================================================
-- 20261219000800_rpc_inventory_orders.sql
-- Catalog reads, batch intake, checkout (stock reservation), payment confirmation,
-- reservation expiry, catch-weight, stock adjustments, refunds, four-eyes and
-- ledger reconciliation. Business-rule failures raise P0001 with a stable HM_* message.
-- =============================================================================

-- ---------------------------------------------------------------- catalog reads
-- Intentionally public: marketing DTO only (retail price + availability BAND, no exact stock).
create function public.get_public_catalog_preview()
returns jsonb
language sql stable security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(row_to_json(t)::jsonb order by t.sort_order, t.cut_key), '[]'::jsonb)
  from (
    select mt.slug as species, mt.sort_order,
           coalesce(p.cut_zone_key, p.category::text) as cut_key,
           min(p.name_en) as name_en, min(p.name_rw) as name_rw, min(p.name_fr) as name_fr,
           min(p.retail_price_rwf) as retail_price_rwf,
           min(p.storage_temp_c) as storage_temp_c,
           case when sum(p.available_kg) <= 0 then 'out'
                when sum(p.available_kg) < 20 then 'low'
                else 'in_stock' end as availability
    from public.products p
    join public.slaughter_batches b on b.id = p.batch_id and b.status = 'active' and b.expires_at > now()
    join public.meat_types mt on mt.id = p.meat_type_id and mt.is_active
    where p.is_published
    group by mt.slug, mt.sort_order, coalesce(p.cut_zone_key, p.category::text)
  ) t
$$;

-- Tier-priced catalog for approved clients: a retail client never sees wholesale prices.
create function public.get_catalog(
  p_species  text default null,
  p_handling public.batch_handling_status default null,
  p_category public.product_category default null
)
returns jsonb
language plpgsql stable security definer
set search_path = ''
as $$
declare
  v_tier public.buyer_tier;
begin
  select p.buyer_tier into v_tier from public.profiles p
   where p.id = (select auth.uid()) and p.role = 'client' and p.account_status = 'approved';
  if v_tier is null then
    raise exception 'HM_FORBIDDEN' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'product_id', p.id, 'sku', p.sku, 'slug', p.slug, 'species', mt.slug,
      'name_en', p.name_en, 'name_rw', p.name_rw, 'name_fr', p.name_fr,
      'description_en', p.description_en, 'description_rw', p.description_rw, 'description_fr', p.description_fr,
      'category', p.category, 'cut_zone_key', p.cut_zone_key, 'unit_type', p.unit_type,
      'image_url', p.image_url, 'storage_temp_c', p.storage_temp_c,
      'unit_price_rwf', case v_tier when 'retail' then p.retail_price_rwf
                                   when 'wholesale' then p.wholesale_price_rwf
                                   else p.hospitality_price_rwf end,
      'min_kg', case v_tier when 'wholesale' then p.min_wholesale_kg else p.min_retail_kg end,
      'step_kg', p.step_kg, 'is_catch_weight', p.is_catch_weight,
      'available_kg', p.available_kg,
      'handling_status', b.handling_status,
      'batch', jsonb_build_object('batch_code', b.batch_code, 'slaughter_at', b.slaughter_at, 'expires_at', b.expires_at)
    ) order by mt.sort_order, p.name_en)
    from public.products p
    join public.slaughter_batches b on b.id = p.batch_id and b.status = 'active' and b.expires_at > now()
    join public.meat_types mt on mt.id = p.meat_type_id and mt.is_active
    where p.is_published and p.available_kg > 0
      and (p_species is null or mt.slug = p_species)
      and (p_handling is null or b.handling_status = p_handling)
      and (p_category is null or p.category = p_category)
  ), '[]'::jsonb);
end
$$;

-- ---------------------------------------------------------------- batch intake
create function public.record_batch_intake(p_product_id uuid, p_kg numeric, p_note text default null)
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_actor uuid := public._require_role(array['super_admin', 'factory_manager']::public.app_role[]);
  v_avail numeric;
begin
  if p_kg is null or p_kg <= 0 or p_kg > 100000 then perform public._invalid('kg'); end if;
  if not exists (select 1 from public.products p join public.slaughter_batches b on b.id = p.batch_id
                  where p.id = p_product_id and b.status = 'active') then
    raise exception 'HM_PRODUCT_UNAVAILABLE';
  end if;
  perform public._apply_stock_movement(p_product_id, 'batch_intake', p_kg, 0, null, left(p_note, 300), null);
  select available_kg into v_avail from public.products where id = p_product_id;
  return jsonb_build_object('product_id', p_product_id, 'available_kg', v_avail, 'actor', v_actor);
end
$$;

-- ------------------------------------------------------------ reserve_order_stock
-- Checkout: validates, prices on the SERVER from DB snapshots, holds stock through the
-- ledger, books delivery-slot capacity and creates the order + items atomically.
create function public.reserve_order_stock(
  p_zone_id           uuid,
  p_slot_id           uuid,
  p_delivery_address  text,
  p_payment_method    text,
  p_items             jsonb,
  p_client_request_id uuid default null
)
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_uid      uuid := (select auth.uid());
  v_tier     public.buyer_tier;
  v_existing public.orders;
  v_zone     public.delivery_zones;
  v_slot     public.delivery_slots;
  v_prod     record;
  r          record;
  l          jsonb;
  v_lines    jsonb := '[]'::jsonb;
  v_steps    numeric;
  v_min      numeric;
  v_price    bigint;
  v_line     bigint;
  v_subtotal bigint := 0;
  v_total_kg numeric := 0;
  v_fee      bigint := 0;
  v_halal    boolean := false;
  v_nonhalal boolean := false;
  v_segregate boolean := false;
  v_fulfil   public.fulfillment_type;
  v_status   public.order_status;
  v_expires  timestamptz;
  v_order_id uuid;
  v_number   text;
begin
  select p.buyer_tier into v_tier from public.profiles p
   where p.id = v_uid and p.role = 'client' and p.account_status = 'approved';
  if v_tier is null then
    raise exception 'HM_FORBIDDEN' using errcode = '42501';
  end if;

  if p_client_request_id is not null then
    select * into v_existing from public.orders where client_id = v_uid and client_request_id = p_client_request_id;
    if found then
      return jsonb_build_object('order_id', v_existing.id, 'order_number', v_existing.order_number,
        'total_rwf', v_existing.total_rwf, 'order_status', v_existing.order_status,
        'stock_expires_at', v_existing.stock_expires_at,
        'requires_segregated_crate', v_existing.requires_segregated_crate, 'replayed', true);
    end if;
  end if;

  if p_payment_method not in ('irembopay', 'mock_irembopay', 'bank_transfer') then
    perform public._invalid('payment_method');
  end if;
  if p_payment_method = 'bank_transfer' and v_tier = 'retail' then
    raise exception 'HM_PAYMENT_METHOD_NOT_ALLOWED' using errcode = '42501';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 50 then
    perform public._invalid('items');
  end if;

  -- products are locked in primary-key order so concurrent carts can never deadlock
  for r in
    select (e ->> 'product_id')::uuid as product_id, sum((e ->> 'weight_kg')::numeric) as weight_kg
      from jsonb_array_elements(p_items) e
     group by 1 order by 1
  loop
    if r.product_id is null or r.weight_kg is null or r.weight_kg <= 0 or r.weight_kg > 100000 then
      perform public._invalid('items');
    end if;
    select p.id, p.sku, p.batch_id, p.meat_type_id, p.is_published, p.available_kg, p.step_kg,
           p.min_retail_kg, p.min_wholesale_kg, p.retail_price_rwf, p.wholesale_price_rwf,
           p.hospitality_price_rwf, b.status as batch_status, b.expires_at, b.handling_status,
           mt.is_active as species_active
      into v_prod
      from public.products p
      join public.slaughter_batches b on b.id = p.batch_id
      join public.meat_types mt on mt.id = p.meat_type_id
     where p.id = r.product_id
     for update of p;
    if not found or not v_prod.is_published or v_prod.batch_status <> 'active'
       or v_prod.expires_at <= now() or not v_prod.species_active then
      raise exception 'HM_PRODUCT_UNAVAILABLE' using detail = 'product:' || r.product_id::text;
    end if;

    v_steps := r.weight_kg / v_prod.step_kg;
    if abs(v_steps - round(v_steps)) > 0.0001 then
      raise exception 'HM_INVALID_STEP' using detail = 'sku:' || v_prod.sku;
    end if;
    v_min := case v_tier when 'wholesale' then v_prod.min_wholesale_kg else v_prod.min_retail_kg end;
    if r.weight_kg < v_min then
      raise exception 'HM_BELOW_MINIMUM' using detail = 'sku:' || v_prod.sku;
    end if;
    if v_prod.available_kg < r.weight_kg then
      raise exception 'HM_INSUFFICIENT_STOCK' using detail = 'sku:' || v_prod.sku;
    end if;

    v_price := case v_tier when 'retail' then v_prod.retail_price_rwf
                           when 'wholesale' then v_prod.wholesale_price_rwf
                           else v_prod.hospitality_price_rwf end;
    v_line := round(r.weight_kg * v_price)::bigint;
    v_subtotal := v_subtotal + v_line;
    v_total_kg := v_total_kg + r.weight_kg;
    v_halal := v_halal or v_prod.handling_status = 'halal_certified';
    v_nonhalal := v_nonhalal or v_prod.handling_status = 'non_halal';
    v_lines := v_lines || jsonb_build_object(
      'product_id', v_prod.id, 'batch_id', v_prod.batch_id, 'meat_type_id', v_prod.meat_type_id,
      'weight', r.weight_kg, 'price', v_price, 'line', v_line, 'handling', v_prod.handling_status);
  end loop;

  if v_halal and v_nonhalal then
    if public._setting_text('segregation.mixed_cart_policy', 'flag') = 'block' then
      raise exception 'HM_MIXED_CART_BLOCKED';
    end if;
    v_segregate := true;
  end if;

  select * into v_zone from public.delivery_zones where id = p_zone_id and is_active;
  if not found then
    raise exception 'HM_ZONE_UNAVAILABLE';
  end if;
  v_fulfil := case when v_zone.is_pickup then 'factory_pickup' else 'delivery' end;
  if v_total_kg < v_zone.min_order_kg then
    raise exception 'HM_BELOW_ZONE_MINIMUM';
  end if;

  if v_fulfil = 'delivery' then
    if p_slot_id is null then perform public._invalid('slot_id'); end if;
    if coalesce(char_length(btrim(p_delivery_address)), 0) < 5 then perform public._invalid('delivery_address'); end if;
    v_fee := case when v_zone.free_above_rwf is not null and v_subtotal >= v_zone.free_above_rwf
                  then 0 else v_zone.fee_rwf end;
  end if;

  if p_slot_id is not null then
    select * into v_slot from public.delivery_slots where id = p_slot_id for update;
    if not found or v_slot.zone_id <> v_zone.id or not v_slot.is_active or v_slot.slot_date < current_date then
      raise exception 'HM_SLOT_UNAVAILABLE';
    end if;
    if v_slot.booked_orders + 1 > v_slot.max_orders or v_slot.booked_weight_kg + v_total_kg > v_slot.max_weight_kg then
      raise exception 'HM_SLOT_FULL';
    end if;
  end if;

  if p_payment_method = 'bank_transfer' then
    v_status := 'reserved';
    v_expires := now() + make_interval(hours => public._setting_int('reservation.manual_transfer_hold_hours', 24));
  else
    v_status := 'pending_payment';
    v_expires := now() + make_interval(mins => public._setting_int('reservation.online_hold_minutes', 20));
  end if;

  v_number := 'HMR-ORD-' || extract(year from now())::integer::text || '-'
              || lpad(public._next_counter('order', extract(year from now())::integer)::text, 6, '0');

  insert into public.orders (order_number, client_id, client_request_id, zone_id, slot_id, fulfillment_type,
      delivery_address, subtotal_rwf, delivery_fee_rwf, total_rwf, payment_method, order_status,
      requires_segregated_crate, stock_expires_at)
  values (v_number, v_uid, p_client_request_id, v_zone.id, p_slot_id, v_fulfil,
      case when v_fulfil = 'delivery' then btrim(p_delivery_address) end,
      v_subtotal, v_fee, v_subtotal + v_fee, p_payment_method, v_status, v_segregate, v_expires)
  returning id into v_order_id;

  for l in select value from jsonb_array_elements(v_lines)
  loop
    insert into public.order_items (order_id, product_id, batch_id, meat_type_id, ordered_weight_kg,
        unit_price_rwf, line_total_rwf, tier_applied, handling_status_snapshot)
    values (v_order_id, (l ->> 'product_id')::uuid, (l ->> 'batch_id')::uuid, (l ->> 'meat_type_id')::uuid,
        (l ->> 'weight')::numeric, (l ->> 'price')::bigint, (l ->> 'line')::bigint, v_tier,
        (l ->> 'handling')::public.batch_handling_status);
    perform public._apply_stock_movement((l ->> 'product_id')::uuid, 'reserve',
        -(l ->> 'weight')::numeric, (l ->> 'weight')::numeric, v_order_id, 'checkout hold', null);
  end loop;

  if p_slot_id is not null then
    update public.delivery_slots
       set booked_orders = booked_orders + 1, booked_weight_kg = booked_weight_kg + v_total_kg
     where id = p_slot_id;
  end if;

  return jsonb_build_object('order_id', v_order_id, 'order_number', v_number, 'total_rwf', v_subtotal + v_fee,
    'delivery_fee_rwf', v_fee, 'order_status', v_status, 'stock_expires_at', v_expires,
    'requires_segregated_crate', v_segregate, 'replayed', false);
end
$$;

-- ------------------------------------------------------ reservation expiry (cron)
create function public._release_expired_reservations_core(p_limit integer)
returns integer
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  r       record;
  it      record;
  v_kg    numeric;
  v_count integer := 0;
  v_grace integer := public._setting_int('reservation.payment_grace_minutes', 10);
begin
  for r in
    select o.id, o.slot_id
      from public.orders o
     where o.order_status in ('pending_payment', 'reserved')
       and o.stock_expires_at < now()
       and not exists (select 1 from public.payments pay
                        where pay.order_id = o.id and pay.status in ('initiated', 'pending')
                          and pay.created_at > now() - make_interval(mins => v_grace))
     order by o.stock_expires_at
     limit greatest(p_limit, 1)
       for update of o skip locked
  loop
    v_kg := 0;
    for it in select product_id, ordered_weight_kg from public.order_items where order_id = r.id order by product_id
    loop
      perform public._apply_stock_movement(it.product_id, 'release_expired',
        it.ordered_weight_kg, -it.ordered_weight_kg, r.id, 'hold expired', null);
      v_kg := v_kg + it.ordered_weight_kg;
    end loop;
    if r.slot_id is not null then
      update public.delivery_slots
         set booked_orders = greatest(booked_orders - 1, 0),
             booked_weight_kg = greatest(booked_weight_kg - v_kg, 0)
       where id = r.slot_id;
    end if;
    update public.payments set status = 'expired' where order_id = r.id and status in ('initiated', 'pending');
    update public.orders
       set order_status = 'cancelled',
           payment_status = case when payment_status = 'pending' then 'failed' else payment_status end
     where id = r.id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end
$$;

create function public.release_expired_reservations(p_limit integer default 200)
returns integer
language plpgsql volatile security definer
set search_path = ''
as $$
begin
  perform public._require_service();
  return public._release_expired_reservations_core(p_limit);
end
$$;

-- ---------------------------------------------------------------- payment core
create function public._confirm_order_core(
  p_order_id uuid, p_provider text, p_external_ref text, p_amount bigint, p_verified_by uuid
)
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  o     public.orders;
  v_pay public.payments;
  it    record;
  v_num text;
begin
  select * into o from public.orders where id = p_order_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'order_not_found');
  end if;
  if o.payment_status = 'paid' then
    return jsonb_build_object('ok', true, 'already', true, 'delivery_number', o.delivery_number);
  end if;

  select * into v_pay from public.payments
   where order_id = o.id and provider = p_provider
     and (external_ref = p_external_ref or status in ('initiated', 'pending', 'awaiting_verification'))
   order by (external_ref = p_external_ref) desc nulls last, created_at desc
   limit 1 for update;
  if not found then
    insert into public.payments (order_id, provider, idempotency_key, external_ref, amount_rwf, status)
    values (o.id, p_provider, 'auto:' || o.id::text || ':' || md5(coalesce(p_external_ref, gen_random_uuid()::text)),
            p_external_ref, greatest(p_amount, 1), 'initiated')
    returning * into v_pay;
  end if;

  if o.order_status = 'cancelled' then
    update public.payments set status = 'succeeded', external_ref = coalesce(p_external_ref, external_ref),
           verified_by = p_verified_by, verified_at = case when p_verified_by is not null then now() end
     where id = v_pay.id;
    return jsonb_build_object('ok', false, 'code', 'order_cancelled_refund_required', 'payment_id', v_pay.id);
  end if;
  if o.order_status not in ('pending_payment', 'reserved') then
    return jsonb_build_object('ok', false, 'code', 'invalid_order_state');
  end if;
  if p_amount is distinct from o.total_rwf then
    return jsonb_build_object('ok', false, 'code', 'amount_mismatch', 'expected', o.total_rwf);
  end if;

  update public.payments
     set status = 'succeeded', external_ref = coalesce(p_external_ref, external_ref), amount_rwf = p_amount,
         verified_by = p_verified_by, verified_at = case when p_verified_by is not null then now() end
   where id = v_pay.id;

  v_num := 'HMR-DEL-' || extract(year from now())::integer::text || '-'
           || lpad(public._next_counter('delivery', extract(year from now())::integer)::text, 5, '0');
  update public.orders
     set payment_status = 'paid', order_status = 'confirmed', delivery_number = v_num, stock_expires_at = null
   where id = o.id;

  for it in select product_id, ordered_weight_kg from public.order_items where order_id = o.id order by product_id
  loop
    perform public._apply_stock_movement(it.product_id, 'sale_commit', 0, -it.ordered_weight_kg, o.id, 'paid', p_verified_by);
  end loop;

  insert into public.notifications (user_id, title, body)
  values (o.client_id, 'payment_confirmed', v_num);
  return jsonb_build_object('ok', true, 'delivery_number', v_num, 'order_status', 'confirmed');
end
$$;

-- Webhook entry point (server key only). Exactly-once is guaranteed by the order row lock inside
-- the core (a second delivery sees payment_status = 'paid'); the immutable event row records the
-- outcome, including mismatches, so finance can review them. Signature + server-to-server
-- verification happen in the app BEFORE this is called.
create function public.confirm_order_payment(
  p_order_id uuid, p_provider text, p_external_event_id text, p_external_ref text,
  p_amount_rwf bigint, p_payload jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_res jsonb;
begin
  perform public._require_service();
  if exists (select 1 from public.payment_events where external_event_id = p_external_event_id) then
    return jsonb_build_object('ok', true, 'duplicate', true);
  end if;
  v_res := public._confirm_order_core(p_order_id, p_provider, p_external_ref, p_amount_rwf, null);
  insert into public.payment_events (provider, external_event_id, payload, signature_valid, processed_at, error_note)
  values (p_provider, p_external_event_id, coalesce(p_payload, '{}'::jsonb), true, now(),
          case when coalesce((v_res ->> 'ok')::boolean, false) then null else left(v_res ->> 'code', 500) end)
  on conflict (external_event_id) do nothing;
  return v_res;
end
$$;

-- -------------------------------------------------------- manual bank transfers
create function public.verify_manual_payment(p_payment_id uuid, p_approve boolean, p_note text default null)
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_actor uuid := public._require_role(array['super_admin', 'finance_officer']::public.app_role[]);
  v_pay   public.payments;
  v_appr  uuid;
  v_res   jsonb;
begin
  select * into v_pay from public.payments where id = p_payment_id for update;
  if not found then raise exception 'HM_NOT_FOUND' using errcode = 'P0002'; end if;
  if v_pay.provider <> 'manual_bank_transfer' or v_pay.status <> 'awaiting_verification' then
    raise exception 'HM_INVALID_STATE' using errcode = '55000';
  end if;

  if not p_approve then
    update public.payments set status = 'rejected', verified_by = v_actor, verified_at = now() where id = v_pay.id;
    update public.orders set payment_status = 'pending' where id = v_pay.order_id;
    return jsonb_build_object('status', 'rejected');
  end if;

  if v_pay.amount_rwf >= public._setting_int('four_eyes.manual_payment_rwf', 500000) then
    if exists (select 1 from public.pending_approvals
                where entity_type = 'manual_payment' and entity_id = v_pay.id and status = 'pending') then
      raise exception 'HM_APPROVAL_ALREADY_PENDING' using errcode = '55000';
    end if;
    insert into public.pending_approvals (entity_type, entity_id, amount_or_kg, requested_by, note, payload)
    values ('manual_payment', v_pay.id, v_pay.amount_rwf, v_actor, left(p_note, 500),
            jsonb_build_object('order_id', v_pay.order_id))
    returning id into v_appr;
    return jsonb_build_object('status', 'pending_approval', 'approval_id', v_appr);
  end if;

  v_res := public._confirm_order_core(v_pay.order_id, 'manual_bank_transfer', v_pay.external_ref, v_pay.amount_rwf, v_actor);
  if (v_res ->> 'ok')::boolean is not true then
    raise exception 'HM_APPLY_FAILED' using detail = coalesce(v_res ->> 'code', 'unknown');
  end if;
  return jsonb_build_object('status', 'confirmed') || v_res;
end
$$;

-- ----------------------------------------------------------------------- refunds
create function public._apply_refund_core(p_payment_id uuid, p_amount bigint)
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_pay public.payments;
  v_new bigint;
begin
  select * into v_pay from public.payments where id = p_payment_id for update;
  if not found then raise exception 'HM_NOT_FOUND' using errcode = 'P0002'; end if;
  if v_pay.status not in ('succeeded', 'partially_refunded') then
    raise exception 'HM_INVALID_STATE' using errcode = '55000';
  end if;
  v_new := v_pay.refunded_rwf + p_amount;
  if p_amount <= 0 or v_new > v_pay.amount_rwf then
    raise exception 'HM_REFUND_EXCEEDS_PAYMENT';
  end if;
  -- explicit casts: a CASE made only of string literals is text, which SQL cannot assign to an enum column
  update public.payments
     set refunded_rwf = v_new,
         status = case when v_new = amount_rwf then 'refunded'::public.payment_attempt_status
                       else 'partially_refunded'::public.payment_attempt_status end
   where id = p_payment_id;
  update public.orders
     set payment_status = case when v_new = v_pay.amount_rwf then 'refunded'::public.payment_status
                               else 'partially_refunded'::public.payment_status end
   where id = v_pay.order_id;
  return jsonb_build_object('payment_id', p_payment_id, 'refunded_rwf', v_new);
end
$$;

create function public.request_refund(p_payment_id uuid, p_amount_rwf bigint, p_reason text)
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_actor uuid := public._require_role(array['super_admin', 'finance_officer']::public.app_role[]);
  v_appr  uuid;
  v_pay   public.payments;
begin
  if p_amount_rwf is null or p_amount_rwf <= 0 then perform public._invalid('amount_rwf'); end if;
  if coalesce(char_length(btrim(p_reason)), 0) < 3 then perform public._invalid('reason'); end if;
  -- validate up front so an approver never receives a request that can only fail
  select * into v_pay from public.payments where id = p_payment_id;
  if not found then raise exception 'HM_NOT_FOUND' using errcode = 'P0002'; end if;
  if v_pay.status not in ('succeeded', 'partially_refunded') then
    raise exception 'HM_INVALID_STATE' using errcode = '55000';
  end if;
  if p_amount_rwf > v_pay.amount_rwf - v_pay.refunded_rwf then
    raise exception 'HM_REFUND_EXCEEDS_PAYMENT';
  end if;
  if p_amount_rwf >= public._setting_int('four_eyes.refund_rwf', 200000) then
    insert into public.pending_approvals (entity_type, entity_id, amount_or_kg, requested_by, note, payload)
    values ('refund', p_payment_id, p_amount_rwf, v_actor, left(btrim(p_reason), 500), '{}'::jsonb)
    returning id into v_appr;
    return jsonb_build_object('status', 'pending_approval', 'approval_id', v_appr);
  end if;
  return jsonb_build_object('status', 'applied') || public._apply_refund_core(p_payment_id, p_amount_rwf);
end
$$;

-- ---------------------------------------------------------- stock adjustments
create function public.log_stock_adjustment(
  p_product_id uuid, p_movement_type public.movement_type, p_delta_kg numeric, p_reason text
)
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_actor uuid := public._require_role(array['super_admin', 'factory_manager']::public.app_role[]);
  v_appr  uuid;
  v_mov   bigint;
begin
  if p_movement_type not in ('spoilage_writeoff', 'manual_adjust') then perform public._invalid('movement_type'); end if;
  if p_delta_kg is null or p_delta_kg = 0 or abs(p_delta_kg) > 100000 then perform public._invalid('delta_kg'); end if;
  if p_movement_type = 'spoilage_writeoff' and p_delta_kg > 0 then perform public._invalid('delta_kg'); end if;
  if coalesce(char_length(btrim(p_reason)), 0) < 3 then perform public._invalid('reason'); end if;
  if not exists (select 1 from public.products where id = p_product_id) then
    raise exception 'HM_NOT_FOUND' using errcode = 'P0002';
  end if;

  if abs(p_delta_kg) >= public._setting_int('four_eyes.stock_adjust_kg', 25) then
    insert into public.pending_approvals (entity_type, entity_id, amount_or_kg, requested_by, note, payload)
    values (case when p_movement_type = 'spoilage_writeoff' then 'stock_writeoff' else 'manual_adjust' end::public.approval_entity,
            p_product_id, abs(p_delta_kg), v_actor, left(btrim(p_reason), 500),
            jsonb_build_object('delta_kg', p_delta_kg, 'movement_type', p_movement_type, 'reason', left(btrim(p_reason), 300)))
    returning id into v_appr;
    return jsonb_build_object('status', 'pending_approval', 'approval_id', v_appr);
  end if;

  begin
    v_mov := public._apply_stock_movement(p_product_id, p_movement_type, p_delta_kg, 0, null, left(btrim(p_reason), 300), null);
  exception when check_violation then
    raise exception 'HM_INSUFFICIENT_STOCK';
  end;
  return jsonb_build_object('status', 'applied', 'movement_id', v_mov);
end
$$;

-- ------------------------------------------------------------- record_catch_weight
create function public.record_catch_weight(p_order_item_id uuid, p_actual_kg numeric)
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_actor uuid := public._require_role(array['super_admin', 'factory_manager']::public.app_role[]);
  v_item  public.order_items;
  o       public.orders;
  v_prod  public.products;
  v_prev  numeric;
  v_delta numeric;
  v_sum   bigint;
  v_open  integer;
begin
  if p_actual_kg is null or p_actual_kg <= 0 or p_actual_kg > 100000 then perform public._invalid('actual_kg'); end if;

  select * into v_item from public.order_items where id = p_order_item_id;
  if not found then raise exception 'HM_NOT_FOUND' using errcode = 'P0002'; end if;
  select * into o from public.orders where id = v_item.order_id for update;
  select * into v_item from public.order_items where id = p_order_item_id for update;
  select * into v_prod from public.products where id = v_item.product_id for update;

  if o.payment_status <> 'paid' or o.order_status not in ('confirmed', 'preparing') then
    raise exception 'HM_INVALID_STATE' using errcode = '55000';
  end if;
  if not v_prod.is_catch_weight then
    raise exception 'HM_NOT_CATCH_WEIGHT';
  end if;
  if abs(p_actual_kg - v_item.ordered_weight_kg) / v_item.ordered_weight_kg * 100 > v_prod.max_catch_weight_variance_pct then
    raise exception 'HM_VARIANCE_EXCEEDED' using detail = 'max_pct:' || v_prod.max_catch_weight_variance_pct::text;
  end if;

  v_prev := coalesce(v_item.actual_dispatched_weight_kg, v_item.ordered_weight_kg);
  v_delta := p_actual_kg - v_prev;
  if v_delta <> 0 then
    begin
      perform public._apply_stock_movement(v_item.product_id, 'catch_weight_adjust', -v_delta, 0, o.id,
                                           'catch weight ' || v_prev::text || ' -> ' || p_actual_kg::text, v_actor);
    exception when check_violation then
      raise exception 'HM_INSUFFICIENT_STOCK';
    end;
  end if;

  update public.order_items set actual_dispatched_weight_kg = p_actual_kg where id = v_item.id;

  select coalesce(sum(round((coalesce(actual_dispatched_weight_kg, ordered_weight_kg) - ordered_weight_kg) * unit_price_rwf)), 0)::bigint,
         count(*) filter (where actual_dispatched_weight_kg is null)
    into v_sum, v_open
    from public.order_items where order_id = o.id;

  update public.orders
     set catch_weight_delta_rwf = v_sum,
         total_rwf = subtotal_rwf + delivery_fee_rwf + v_sum,
         order_status = case when v_open = 0 then 'packed_weighed'::public.order_status
                             else 'preparing'::public.order_status end
   where id = o.id
   returning total_rwf, order_status into o.total_rwf, o.order_status;

  return jsonb_build_object('order_item_id', v_item.id, 'ordered_kg', v_item.ordered_weight_kg,
    'actual_kg', p_actual_kg, 'catch_weight_delta_rwf', v_sum, 'total_rwf', o.total_rwf, 'order_status', o.order_status);
end
$$;

-- ------------------------------------------------------- four-eyes decision
create function public.decide_four_eyes_approval(p_approval_id uuid, p_approve boolean, p_note text default null)
returns jsonb
language plpgsql volatile security definer
set search_path = ''
as $$
declare
  v_actor uuid := public._require_role(array['super_admin', 'finance_officer', 'factory_manager']::public.app_role[]);
  v_role  public.app_role := public.current_staff_role();
  a       public.pending_approvals;
  v_pay   public.payments;
  v_res   jsonb;
begin
  select * into a from public.pending_approvals where id = p_approval_id for update;
  if not found then raise exception 'HM_NOT_FOUND' using errcode = 'P0002'; end if;
  if a.status <> 'pending' then raise exception 'HM_INVALID_STATE' using errcode = '55000'; end if;
  if a.requested_by = v_actor then raise exception 'HM_FOUR_EYES_VIOLATION' using errcode = '42501'; end if;
  if v_role <> 'super_admin' and not (
       (v_role = 'finance_officer' and a.entity_type in ('manual_payment', 'refund'))
       or (v_role = 'factory_manager' and a.entity_type in ('stock_writeoff', 'manual_adjust'))) then
    raise exception 'HM_FORBIDDEN' using errcode = '42501';
  end if;

  if not p_approve then
    update public.pending_approvals
       set status = 'rejected', approved_by = v_actor, decided_at = now(), note = coalesce(left(p_note, 500), note)
     where id = a.id;
    return jsonb_build_object('status', 'rejected');
  end if;

  if a.entity_type = 'manual_payment' then
    select * into v_pay from public.payments where id = a.entity_id for update;
    v_res := public._confirm_order_core((a.payload ->> 'order_id')::uuid, 'manual_bank_transfer',
                                        v_pay.external_ref, v_pay.amount_rwf, v_actor);
    if (v_res ->> 'ok')::boolean is not true then
      raise exception 'HM_APPLY_FAILED' using detail = coalesce(v_res ->> 'code', 'unknown');
    end if;
  elsif a.entity_type = 'refund' then
    v_res := public._apply_refund_core(a.entity_id, a.amount_or_kg::bigint);
  else
    begin
      perform public._apply_stock_movement(a.entity_id, (a.payload ->> 'movement_type')::public.movement_type,
        (a.payload ->> 'delta_kg')::numeric, 0, null, a.payload ->> 'reason', v_actor);
    exception when check_violation then
      raise exception 'HM_INSUFFICIENT_STOCK';
    end;
  end if;

  update public.pending_approvals
     set status = 'approved', approved_by = v_actor, decided_at = now(), note = coalesce(left(p_note, 500), note)
   where id = a.id;
  return jsonb_build_object('status', 'approved');
end
$$;

-- ------------------------------------------------------------ ledger reconciliation
create function public.reconcile_stock_ledger()
returns table (
  product_id uuid, sku text,
  expected_available_kg numeric, actual_available_kg numeric,
  expected_reserved_kg numeric, actual_reserved_kg numeric,
  open_order_reserved_kg numeric, issue text
)
language plpgsql stable security definer
set search_path = ''
as $$
begin
  if coalesce((select auth.role()), '') <> 'service_role' then
    perform public._require_role(array['super_admin', 'factory_manager', 'finance_officer']::public.app_role[]);
  end if;
  return query
    with led as (
      select sm.product_id as pid, sum(sm.delta_available_kg) as a, sum(sm.delta_reserved_kg) as r
        from public.stock_movements sm group by sm.product_id),
    held as (
      select oi.product_id as pid, sum(oi.ordered_weight_kg) as h
        from public.order_items oi join public.orders o on o.id = oi.order_id
       where o.order_status in ('pending_payment', 'reserved') group by oi.product_id)
    select p.id, p.sku,
           coalesce(l.a, 0), p.available_kg, coalesce(l.r, 0), p.reserved_kg, coalesce(h.h, 0),
           case when p.available_kg <> coalesce(l.a, 0) then 'available_drift'
                when p.reserved_kg <> coalesce(l.r, 0) then 'reserved_drift'
                else 'reserved_vs_open_orders' end
      from public.products p
      left join led l on l.pid = p.id
      left join held h on h.pid = p.id
     where p.available_kg <> coalesce(l.a, 0)
        or p.reserved_kg <> coalesce(l.r, 0)
        or p.reserved_kg <> coalesce(h.h, 0);
end
$$;

-- ----------------------------------------------------------------------- grants
revoke all on function
  public._release_expired_reservations_core(integer),
  public._confirm_order_core(uuid, text, text, bigint, uuid),
  public._apply_refund_core(uuid, bigint)
  from public, anon, authenticated, service_role;

grant execute on function public.get_public_catalog_preview() to anon, authenticated;
grant execute on function
  public.get_catalog(text, public.batch_handling_status, public.product_category),
  public.record_batch_intake(uuid, numeric, text),
  public.reserve_order_stock(uuid, uuid, text, text, jsonb, uuid),
  public.verify_manual_payment(uuid, boolean, text),
  public.request_refund(uuid, bigint, text),
  public.log_stock_adjustment(uuid, public.movement_type, numeric, text),
  public.record_catch_weight(uuid, numeric),
  public.decide_four_eyes_approval(uuid, boolean, text),
  public.reconcile_stock_ledger()
to authenticated;
grant execute on function
  public.release_expired_reservations(integer),
  public.confirm_order_payment(uuid, text, text, text, bigint, jsonb),
  public.reconcile_stock_ledger()
to service_role;
