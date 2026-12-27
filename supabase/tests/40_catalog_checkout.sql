-- 40_catalog_checkout.sql
-- Stock ledger, tier-priced catalogue, checkout (server-side pricing, idempotency, slots,
-- mixed halal carts), reservation expiry and order visibility.
begin;
select plan(58);
select tests.fixture();
select tests.catalog_fixture();

-- ================================================================ inventory ledger
select tests.authenticate_as('factory', 'aal2');
select is(((select public.record_batch_intake(tests.uid('p_hid'), 3, 'first intake')) ->> 'available_kg')::numeric,
  3::numeric, 'batch intake books stock through the ledger');
select is(tests.err_detail($$select public.record_batch_intake(tests.uid('p_top'), 0, 'x')$$),
  'field:kg', 'an intake must be a positive weight');
select tests.authenticate_as('dispatcher', 'aal2');
select throws_ok($$select public.record_batch_intake(tests.uid('p_top'), 5, 'x')$$,
  '42501', 'HM_FORBIDDEN', 'a dispatcher cannot book intake');
select tests.authenticate_as('factory', 'aal1');
select throws_ok($$select public.record_batch_intake(tests.uid('p_top'), 5, 'x')$$,
  '42501', 'HM_MFA_REQUIRED', 'booking intake needs a second factor');
select tests.clear_authentication();
select is(tests.err_state($$update public.products set available_kg = 999 where sku = 'ORD-BEEF-TOP'$$),
  '42501', 'stock columns cannot be edited directly, even by the table owner');
select throws_ok($$insert into public.stock_movements (product_id, batch_id, movement_type, delta_available_kg, delta_reserved_kg)
    select id, batch_id, 'batch_intake', -5, 0 from public.products where sku = 'ORD-BEEF-TOP'$$,
  '23514', null, 'a ledger row with the wrong sign for its movement type is rejected');

-- ============================================================ tier-priced catalogue
select tests.authenticate_as('retail');
select is((select (e ->> 'unit_price_rwf')::bigint from jsonb_array_elements(public.get_catalog()) e
            where e ->> 'sku' = 'ORD-BEEF-TOP'), 8000::bigint, 'a retail client is shown the retail price');
select is((select count(*) from jsonb_array_elements(public.get_catalog()) e where e ->> 'sku' = 'ORD-BEEF-HID'),
  0::bigint, 'unpublished products are not in the catalogue');
select is((select count(*) from jsonb_array_elements(public.get_catalog('goat')) e where e ->> 'species' <> 'goat'),
  0::bigint, 'the species filter returns only that species');
select ok(jsonb_array_length(public.get_catalog('beef')) > 0, 'the species filter keeps the matching products');
select tests.authenticate_as('wholesale');
select is((select (e ->> 'unit_price_rwf')::bigint from jsonb_array_elements(public.get_catalog()) e
            where e ->> 'sku' = 'ORD-BEEF-TOP'), 7000::bigint, 'a wholesale client is shown the wholesale price');
select tests.authenticate_as('pending');
select throws_ok($$select public.get_catalog()$$, '42501', 'HM_FORBIDDEN',
  'a client who is not approved cannot see the catalogue');
select tests.authenticate_as('factory', 'aal2');
select throws_ok($$select public.get_catalog()$$, '42501', 'HM_FORBIDDEN',
  'staff use the admin console, not the client catalogue');
select tests.authenticate_as_anon();
select ok(public.get_public_catalog_preview()::text ~ 'Topside', 'the public preview lists published products');
select ok(public.get_public_catalog_preview()::text !~ '(wholesale|hospitality|available_kg|batch)',
  'the public preview exposes no tier prices, exact stock or batch data');
select is((select array_agg(e ->> 'species') from jsonb_array_elements(public.get_public_catalog_preview()) e),
  array['beef', 'goat', 'mutton', 'poultry', 'pork'],
  'every active species is listed in order, even with nothing on sale; rabbit stays inactive and is not');
select is((select count(*) from jsonb_array_elements(public.get_public_catalog_preview()) e,
                  jsonb_array_elements(e -> 'cuts') c
            where c ->> 'cut_key' = 'hidden' or c ->> 'name_en' = 'Hidden'), 0::bigint,
  'unpublished products never appear as cuts');
select is((select array_agg(distinct k order by k)
             from jsonb_array_elements(public.get_public_catalog_preview()) e,
                  jsonb_array_elements(e -> 'cuts') c,
                  jsonb_object_keys(c) k),
  array['availability', 'cut_key', 'name_en', 'name_fr', 'name_rw', 'retail_price_rwf'],
  'a listed cut exposes exactly the public fields');

-- ====================================================================== checkout
select tests.authenticate_as('retail');
select tests.keep('o1', tests.checkout('kamonyi', 's_a', 'mock_irembopay', tests.cart('p_top', 10),
  'aaaaaaaa-0000-4000-8000-000000000001'));
select is((tests.kept('o1') ->> 'total_rwf')::bigint, 82000::bigint,
  'prices come from the server: 10 kg x 8,000 + 2,000 delivery');
select is(tests.kept('o1') ->> 'order_status', 'pending_payment', 'online orders start as pending_payment');
select tests.clear_authentication();
select is((select available_kg::text || '/' || reserved_kg::text from public.products where sku = 'ORD-BEEF-TOP'),
  '490.000/10.000', 'checkout moves stock from available to reserved');
select is((select booked_orders::text || '/' || booked_weight_kg::text from public.delivery_slots
            where id = tests.uid('s_a')), '1/10.000', 'checkout books delivery-slot capacity');
select tests.authenticate_as('retail');
select is((tests.checkout('kamonyi', 's_a', 'mock_irembopay', tests.cart('p_top', 10),
    'aaaaaaaa-0000-4000-8000-000000000001')) ->> 'replayed', 'true',
  'the same client_request_id replays the original order');
select tests.clear_authentication();
select is((select available_kg from public.products where sku = 'ORD-BEEF-TOP'), 490.000::numeric,
  'a replay does not reserve stock twice');

select tests.authenticate_as('retail');
select tests.keep('o2', tests.checkout('kamonyi', 's_a', 'mock_irembopay',
  jsonb_build_array((tests.cart('p_top', 5) -> 0) || '{"unit_price_rwf": 1}'::jsonb)));
select is((tests.kept('o2') ->> 'total_rwf')::bigint, 42000::bigint,
  'a client-supplied price is ignored (5 kg x 8,000 + 2,000)');
select throws_ok($$select tests.checkout('kamonyi', 's_a', 'mock_irembopay', tests.cart('p_top', 5))$$,
  'P0001', 'HM_SLOT_FULL', 'a full delivery slot refuses further orders');
select tests.keep('o3', tests.checkout('kamonyi', 's_w', 'mock_irembopay', tests.cart('p_top', 10)));
select throws_ok($$select tests.checkout('kamonyi', 's_w', 'mock_irembopay', tests.cart('p_top', 10))$$,
  'P0001', 'HM_SLOT_FULL', 'a slot refuses orders beyond its weight capacity');

select throws_ok($$select tests.checkout('factory_pickup', null, 'mock_irembopay', tests.cart('p_top', 0.5))$$,
  'P0001', 'HM_BELOW_MINIMUM', 'orders below the product minimum are refused');
select throws_ok($$select tests.checkout('factory_pickup', null, 'mock_irembopay', tests.cart('p_top', 1.2))$$,
  'P0001', 'HM_INVALID_STEP', 'weights must follow the product step');
select throws_ok($$select tests.checkout('factory_pickup', null, 'mock_irembopay', tests.cart('p_top', 1000))$$,
  'P0001', 'HM_INSUFFICIENT_STOCK', 'a cart larger than the available stock is refused');
select throws_ok($$select tests.checkout('factory_pickup', null, 'mock_irembopay', tests.cart('p_hid', 1))$$,
  'P0001', 'HM_PRODUCT_UNAVAILABLE', 'unpublished products cannot be ordered');
select throws_ok($$select tests.checkout('kamonyi', 's_w', 'mock_irembopay', tests.cart('p_top', 2))$$,
  'P0001', 'HM_BELOW_ZONE_MINIMUM', 'orders below the delivery-zone minimum are refused');
select throws_ok($$select tests.checkout('factory_pickup', null, 'bank_transfer', tests.cart('p_top', 3))$$,
  '42501', 'HM_PAYMENT_METHOD_NOT_ALLOWED', 'retail clients cannot pay by bank transfer');
select is(tests.err_detail($$select tests.checkout('factory_pickup', null, 'cash', tests.cart('p_top', 3))$$),
  'field:payment_method', 'unknown payment methods are rejected');
select throws_ok($$select tests.checkout('kigali', 's_a', 'mock_irembopay', tests.cart('p_top', 10))$$,
  'P0001', 'HM_SLOT_UNAVAILABLE', 'a slot from another zone cannot be used');
select is(tests.err_detail(format($$select public.reserve_order_stock(%L, %L, null, 'mock_irembopay', %L)$$,
    (select id from public.delivery_zones where slug = 'kamonyi'), tests.uid('s_w'), tests.cart('p_top', 5))),
  'field:delivery_address', 'a delivery order needs an address');

select tests.keep('o4', tests.checkout('factory_pickup', null, 'mock_irembopay',
  tests.cart('p_top', 3) || tests.cart('p_brk', 2)));
select is((tests.kept('o4') ->> 'requires_segregated_crate')::boolean, true,
  'a halal + non-halal cart is flagged for a segregated crate');
select is((tests.kept('o4') ->> 'total_rwf')::bigint, 36000::bigint,
  'pickup orders carry no delivery fee (3 x 8,000 + 2 x 6,000)');
select tests.clear_authentication();
update public.app_settings set value = '"block"'::jsonb where key = 'segregation.mixed_cart_policy';
select tests.authenticate_as('retail');
select throws_ok($$select tests.checkout('factory_pickup', null, 'mock_irembopay', tests.cart('p_top', 3) || tests.cart('p_brk', 2))$$,
  'P0001', 'HM_MIXED_CART_BLOCKED', 'the mixed-cart policy can block instead of flag');
select tests.clear_authentication();
update public.app_settings set value = '"flag"'::jsonb where key = 'segregation.mixed_cart_policy';

select tests.authenticate_as('pending');
select throws_ok($$select tests.checkout('factory_pickup', null, 'mock_irembopay', tests.cart('p_top', 3))$$,
  '42501', 'HM_FORBIDDEN', 'a client who is not approved cannot check out');
select tests.authenticate_as('factory', 'aal2');
select throws_ok($$select tests.checkout('factory_pickup', null, 'mock_irembopay', tests.cart('p_top', 3))$$,
  '42501', 'HM_FORBIDDEN', 'staff accounts cannot check out');

select tests.authenticate_as('wholesale');
select tests.keep('o5', tests.checkout('kigali', 's_kgl', 'mock_irembopay', tests.cart('p_top', 50)));
select is((tests.kept('o5') ->> 'delivery_fee_rwf')::bigint, 0::bigint,
  'delivery is free above the zone threshold (50 kg x 7,000 = 350,000)');
select tests.keep('o6', tests.checkout('factory_pickup', null, 'bank_transfer', tests.cart('p_top', 100)));
select is(tests.kept('o6') ->> 'order_status', 'reserved', 'a wholesale bank-transfer order holds stock as reserved');
select ok((tests.kept('o6') ->> 'stock_expires_at')::timestamptz > now() + interval '23 hours',
  'the bank-transfer hold lasts 24 hours');

-- ============================================================== reservation expiry
select tests.clear_authentication();
insert into public.payments (order_id, provider, idempotency_key, amount_rwf, status)
  values ((tests.kept('o2') ->> 'order_id')::uuid, 'mock_irembopay', 'idem-o2-0001', 42000, 'pending');
update public.orders set stock_expires_at = now() - interval '1 hour'
 where id in ((tests.kept('o2') ->> 'order_id')::uuid, (tests.kept('o3') ->> 'order_id')::uuid,
              (tests.kept('o4') ->> 'order_id')::uuid);
select tests.authenticate_as_service();
select is(public.release_expired_reservations(), 2,
  'expired holds are released, but not while a payment attempt is in flight');
select tests.clear_authentication();
select is((select order_status::text from public.orders where id = (tests.kept('o4') ->> 'order_id')::uuid),
  'cancelled', 'the expired order is cancelled');
select is((select order_status::text from public.orders where id = (tests.kept('o2') ->> 'order_id')::uuid),
  'pending_payment', 'an order with a live payment attempt keeps its hold');
select is((select available_kg::text || '/' || reserved_kg::text from public.products where sku = 'ORD-BEEF-TOP'),
  '335.000/165.000', 'released stock returns to available');
select is((select booked_orders::text || '/' || booked_weight_kg::text from public.delivery_slots
            where id = tests.uid('s_w')), '0/0.000', 'the slot capacity is freed as well');
select tests.authenticate_as('retail');
select throws_ok($$select public.release_expired_reservations()$$, '42501', null,
  'clients cannot trigger the release job');

-- ============================================================== order visibility
select is((select count(*) from public.orders), 4::bigint, 'a client sees only their own orders');
select is((select count(*) from public.order_items), 5::bigint, 'a client sees only their own order items');
select throws_ok($$update public.orders set total_rwf = 1$$, '42501', null, 'clients cannot edit orders');
select throws_ok(format($$insert into public.orders (order_number, client_id) values ('X', %L)$$, tests.uid('retail')),
  '42501', null, 'clients cannot create orders directly');
select tests.authenticate_as('wholesale');
select is((select count(*) from public.orders), 2::bigint, 'another client sees only their own orders');
select tests.authenticate_as('gate', 'aal2');
select is((select count(*) from public.orders), 0::bigint, 'gate officers cannot read orders');
select tests.authenticate_as('dispatcher', 'aal2');
select is((select count(*) from public.orders), 6::bigint, 'a dispatcher reads every order');

select tests.authenticate_as('admin', 'aal2');
select is((select count(*) from public.reconcile_stock_ledger()), 0::bigint,
  'the stock ledger reconciles with product balances and open holds');

select * from finish();
rollback;
