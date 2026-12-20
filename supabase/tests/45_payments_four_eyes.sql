-- 45_payments_four_eyes.sql
-- Payment webhook (exactly-once), catch weight, manual bank transfers, refunds, stock
-- write-offs with four-eyes approval, and ledger reconciliation / drift detection.
begin;
select plan(55);
select tests.fixture();
select tests.catalog_fixture();

-- ------------------------------------------------------------------ scenario setup
select tests.authenticate_as('retail');
select tests.keep('o1', tests.checkout('kamonyi', 's_a', 'mock_irembopay', tests.cart('p_top', 10)));   -- 82,000
select tests.keep('o2', tests.checkout('kamonyi', 's_a', 'mock_irembopay', tests.cart('p_top', 5)));    -- 42,000
select tests.keep('o4', tests.checkout('factory_pickup', null, 'mock_irembopay', tests.cart('p_top', 3))); -- 24,000
select tests.authenticate_as('wholesale');
select tests.keep('o6', tests.checkout('factory_pickup', null, 'bank_transfer', tests.cart('p_top', 100))); -- 700,000
select tests.keep('o7', tests.checkout('factory_pickup', null, 'bank_transfer', tests.cart('p_brk', 12)));  -- 60,000
select tests.keep('o8', tests.checkout('factory_pickup', null, 'bank_transfer', tests.cart('p_brk', 10)));  -- 50,000
select tests.clear_authentication();
insert into tests.ids values
  ('o1', (tests.kept('o1') ->> 'order_id')::uuid), ('o2', (tests.kept('o2') ->> 'order_id')::uuid),
  ('o4', (tests.kept('o4') ->> 'order_id')::uuid), ('o6', (tests.kept('o6') ->> 'order_id')::uuid),
  ('o7', (tests.kept('o7') ->> 'order_id')::uuid), ('o8', (tests.kept('o8') ->> 'order_id')::uuid);
insert into public.payments (order_id, provider, idempotency_key, external_ref, amount_rwf, status) values
  (tests.uid('o6'), 'manual_bank_transfer', 'manual-o6-0001', 'BK-0006', 700000, 'awaiting_verification'),
  (tests.uid('o7'), 'manual_bank_transfer', 'manual-o7-0001', 'BK-0007', 60000,  'awaiting_verification'),
  (tests.uid('o8'), 'manual_bank_transfer', 'manual-o8-0001', 'BK-0008', 50000,  'awaiting_verification');
update public.orders set payment_status = 'awaiting_verification' where id in (tests.uid('o6'), tests.uid('o7'), tests.uid('o8'));
insert into tests.ids select 'pay6', id from public.payments where idempotency_key = 'manual-o6-0001';
insert into tests.ids select 'pay7', id from public.payments where idempotency_key = 'manual-o7-0001';
insert into tests.ids select 'pay8', id from public.payments where idempotency_key = 'manual-o8-0001';
-- o4 expires and is cancelled by the release job
update public.orders set stock_expires_at = now() - interval '1 hour' where id = tests.uid('o4');
select tests.authenticate_as_service();
select public.release_expired_reservations();

-- ============================================================ payment webhook (service)
select tests.keep('c1', public.confirm_order_payment(tests.uid('o1'), 'mock_irembopay', 'evt-0001', 'REF-0001', 82000,
  '{"status":"paid"}'));
select is((tests.kept('c1') ->> 'ok')::boolean, true, 'a valid payment event confirms the order');
select ok((tests.kept('c1') ->> 'delivery_number') ~ '^HMR-DEL-[0-9]{4}-[0-9]{5}$', 'a delivery number is issued on payment');
select tests.clear_authentication();
select is((select order_status::text || '/' || payment_status::text from public.orders where id = tests.uid('o1')),
  'confirmed/paid', 'the order is confirmed and paid');
select is((select sum(delta_reserved_kg) from public.stock_movements
            where order_id = tests.uid('o1') and movement_type = 'sale_commit'), -10.000::numeric,
  'payment commits the held stock');
select tests.authenticate_as_service();
select is((public.confirm_order_payment(tests.uid('o1'), 'mock_irembopay', 'evt-0001', 'REF-0001', 82000)) ->> 'duplicate',
  'true', 'a duplicate webhook delivery is acknowledged without side effects');
select tests.clear_authentication();
select is((select count(*) from public.stock_movements where order_id = tests.uid('o1') and movement_type = 'sale_commit'),
  1::bigint, 'a duplicate delivery never commits stock twice');
select tests.authenticate_as_service();
select is((public.confirm_order_payment(tests.uid('o1'), 'mock_irembopay', 'evt-0001b', 'REF-0001', 82000)) ->> 'already',
  'true', 'a re-sent event under a new id for a paid order is idempotent');
select is((public.confirm_order_payment(tests.uid('o2'), 'mock_irembopay', 'evt-0002', 'REF-0002', 41999)) ->> 'code',
  'amount_mismatch', 'a payment for the wrong amount is not accepted');
select tests.clear_authentication();
select is((select error_note from public.payment_events where external_event_id = 'evt-0002'),
  'amount_mismatch', 'the mismatch is recorded on the event for finance review');
select is((select order_status::text from public.orders where id = tests.uid('o2')),
  'pending_payment', 'a mismatched payment does not confirm the order');
select tests.authenticate_as('finance', 'aal2');
select throws_ok($$select public.confirm_order_payment(tests.uid('o2'), 'mock_irembopay', 'evt-x', 'REF-X', 42000)$$,
  '42501', null, 'staff cannot call the webhook function with a user session');
select tests.authenticate_as_service();
select is((public.confirm_order_payment(tests.uid('o4'), 'mock_irembopay', 'evt-0004', 'REF-0004', 24000)) ->> 'code',
  'order_cancelled_refund_required', 'a payment for a cancelled order is flagged for refund');

-- ================================================================== catch weight
select tests.clear_authentication();
insert into tests.ids select 'i1', id from public.order_items where order_id = tests.uid('o1');
insert into tests.ids select 'i2', id from public.order_items where order_id = tests.uid('o2');
select tests.authenticate_as('dispatcher', 'aal2');
select throws_ok(format($$select public.record_catch_weight(%L, 10.2)$$, tests.uid('i1')),
  '42501', 'HM_FORBIDDEN', 'only factory staff record catch weights');
select tests.authenticate_as('factory', 'aal2');
select throws_ok(format($$select public.record_catch_weight(%L, 11)$$, tests.uid('i1')),
  'P0001', 'HM_VARIANCE_EXCEEDED', 'a weight beyond the allowed variance is refused');
select tests.keep('w1', public.record_catch_weight(tests.uid('i1'), 10.4));
select is((tests.kept('w1') ->> 'total_rwf')::bigint, 85200::bigint, 'the order total follows the actual weight (+0.4 kg x 8,000)');
select is(tests.kept('w1') ->> 'order_status', 'packed_weighed', 'a fully weighed order becomes packed_weighed');
select throws_ok(format($$select public.record_catch_weight(%L, 10.1)$$, tests.uid('i1')),
  '55000', 'HM_INVALID_STATE', 'a packed order cannot be re-weighed');
select throws_ok(format($$select public.record_catch_weight(%L, 5)$$, tests.uid('i2')),
  '55000', 'HM_INVALID_STATE', 'an unpaid order cannot be weighed');
select tests.clear_authentication();
select is((select delta_available_kg from public.stock_movements
            where order_id = tests.uid('o1') and movement_type = 'catch_weight_adjust'), -0.400::numeric,
  'the catch-weight difference is booked through the ledger');

-- ===================================================== manual bank transfers (four-eyes)
select tests.authenticate_as('wholesale');
select throws_ok(format($$select public.verify_manual_payment(%L, true)$$, tests.uid('pay6')),
  '42501', 'HM_FORBIDDEN', 'clients cannot verify payments');
select tests.authenticate_as('finance', 'aal2');
select tests.keep('v6', public.verify_manual_payment(tests.uid('pay6'), true, 'statement line 42'));
select is(tests.kept('v6') ->> 'status', 'pending_approval', 'a manual payment of 500,000 RWF or more needs a second approver');
select is((select payment_status::text from public.orders where id = tests.uid('o6')),
  'awaiting_verification', 'the order stays unpaid until the second approver decides');
select throws_ok(format($$select public.verify_manual_payment(%L, true)$$, tests.uid('pay6')),
  '55000', 'HM_APPROVAL_ALREADY_PENDING', 'only one open approval per payment');
select throws_ok(format($$select public.decide_four_eyes_approval(%L, true)$$, (tests.kept('v6') ->> 'approval_id')::uuid),
  '42501', 'HM_FOUR_EYES_VIOLATION', 'the requester cannot approve their own request');
select tests.authenticate_as('factory', 'aal2');
select throws_ok(format($$select public.decide_four_eyes_approval(%L, true)$$, (tests.kept('v6') ->> 'approval_id')::uuid),
  '42501', 'HM_FORBIDDEN', 'a factory manager cannot decide payment approvals');
select tests.authenticate_as('admin', 'aal2');
select is((select public.decide_four_eyes_approval((tests.kept('v6') ->> 'approval_id')::uuid, true, 'matches statement') ->> 'status'),
  'approved', 'a second approver completes the manual payment');
select is((select order_status::text || '/' || payment_status::text from public.orders where id = tests.uid('o6')),
  'confirmed/paid', 'the manual payment confirms the order');
select is((select verified_by = tests.uid('admin') from public.payments where id = tests.uid('pay6')),
  true, 'the payment records who verified it');
select tests.authenticate_as('finance', 'aal2');
select is((public.verify_manual_payment(tests.uid('pay7'), true)) ->> 'status', 'confirmed',
  'a small manual payment is confirmed by a single finance officer');
select is((public.verify_manual_payment(tests.uid('pay8'), false, 'amount does not match')) ->> 'status', 'rejected',
  'a manual payment can be rejected');
select is((select payment_status::text from public.orders where id = tests.uid('o8')),
  'pending', 'a rejected transfer returns the order to pending');

-- ===================================================================== refunds
select is((public.request_refund(tests.uid('pay7'), 20000, 'damaged goods')) ->> 'status', 'applied',
  'a small refund is applied immediately');
select is((select refunded_rwf::text || '/' || status::text from public.payments where id = tests.uid('pay7')),
  '20000/partially_refunded', 'the payment tracks what has been refunded');
select throws_ok(format($$select public.request_refund(%L, 50000, 'too much')$$, tests.uid('pay7')),
  'P0001', 'HM_REFUND_EXCEEDS_PAYMENT', 'a refund cannot exceed what is left of the payment');
select throws_ok($$select public.request_refund(gen_random_uuid(), 1000, 'unknown payment')$$,
  'P0002', 'HM_NOT_FOUND', 'refunding an unknown payment is refused up front');
select throws_ok(format($$select public.request_refund(%L, 1000, 'not paid yet')$$, tests.uid('pay8')),
  '55000', 'HM_INVALID_STATE', 'only paid payments can be refunded');
select is(tests.err_detail(format($$select public.request_refund(%L, 1000, 'x')$$, tests.uid('pay7'))),
  'field:reason', 'a refund needs a reason');
select tests.keep('r1', public.request_refund(tests.uid('pay6'), 300000, 'order cancelled by client'));
select is(tests.kept('r1') ->> 'status', 'pending_approval', 'a refund of 200,000 RWF or more needs a second approver');
select throws_ok(format($$select public.decide_four_eyes_approval(%L, true)$$, (tests.kept('r1') ->> 'approval_id')::uuid),
  '42501', 'HM_FOUR_EYES_VIOLATION', 'the requester cannot approve their own refund');
select tests.authenticate_as('admin', 'aal2');
select is((public.decide_four_eyes_approval((tests.kept('r1') ->> 'approval_id')::uuid, true)) ->> 'status',
  'approved', 'a second approver approves the refund');
select is((select refunded_rwf::text || '/' || status::text from public.payments where id = tests.uid('pay6')),
  '300000/partially_refunded', 'the approved refund is applied');

-- ============================================================ stock write-offs
select tests.authenticate_as('factory', 'aal2');
select is((public.log_stock_adjustment(tests.uid('p_brk'), 'spoilage_writeoff', -5, 'cold room failure')) ->> 'status',
  'applied', 'a small write-off is applied immediately');
select is(tests.err_detail($$select public.log_stock_adjustment(tests.uid('p_brk'), 'spoilage_writeoff', 5, 'wrong sign')$$),
  'field:delta_kg', 'a write-off must reduce stock');
select is(tests.err_detail($$select public.log_stock_adjustment(tests.uid('p_brk'), 'spoilage_writeoff', -5, 'x')$$),
  'field:reason', 'a write-off needs a reason');
select tests.keep('s1', public.log_stock_adjustment(tests.uid('p_brk'), 'spoilage_writeoff', -30, 'power outage, rack lost'));
select is(tests.kept('s1') ->> 'status', 'pending_approval', 'a write-off of 25 kg or more needs a second approver');
select throws_ok(format($$select public.decide_four_eyes_approval(%L, true)$$, (tests.kept('s1') ->> 'approval_id')::uuid),
  '42501', 'HM_FOUR_EYES_VIOLATION', 'the requester cannot approve their own write-off');
select tests.authenticate_as('finance', 'aal2');
select throws_ok(format($$select public.decide_four_eyes_approval(%L, true)$$, (tests.kept('s1') ->> 'approval_id')::uuid),
  '42501', 'HM_FORBIDDEN', 'a finance officer cannot approve stock write-offs');
select tests.authenticate_as('admin', 'aal2');
select is((public.decide_four_eyes_approval((tests.kept('s1') ->> 'approval_id')::uuid, true)) ->> 'status',
  'approved', 'a second approver approves the write-off');
select tests.clear_authentication();
select is((select sum(delta_available_kg) from public.stock_movements
            where product_id = tests.uid('p_brk') and movement_type = 'spoilage_writeoff'), -35.000::numeric,
  'approved write-offs are booked through the ledger');
select tests.authenticate_as('factory', 'aal2');
select throws_ok($$select public.log_stock_adjustment(tests.uid('p_hid'), 'spoilage_writeoff', -2, 'nothing to write off')$$,
  'P0001', 'HM_INSUFFICIENT_STOCK', 'a write-off cannot take stock below zero');
select tests.keep('s2', public.log_stock_adjustment(tests.uid('p_brk'), 'manual_adjust', -26, 'recount difference'));
select tests.authenticate_as('admin', 'aal2');
select is((public.decide_four_eyes_approval((tests.kept('s2') ->> 'approval_id')::uuid, false, 'recount again')) ->> 'status',
  'rejected', 'an approver can reject a request');
select tests.clear_authentication();
select is((select count(*) from public.stock_movements where movement_type = 'manual_adjust'), 0::bigint,
  'a rejected request books nothing');

-- ============================================================ reconciliation
select tests.authenticate_as('admin', 'aal2');
select is((select count(*) from public.reconcile_stock_ledger()), 0::bigint,
  'the ledger reconciles after the whole scenario');
select tests.clear_authentication();
do $$ begin
  perform set_config('humura.ledger_apply', 'on', true);
  update public.products set available_kg = available_kg + 1 where sku = 'ORD-BEEF-TOP';
  perform set_config('humura.ledger_apply', 'off', true);
end $$;
select tests.authenticate_as('admin', 'aal2');
select is((select issue from public.reconcile_stock_ledger() where sku = 'ORD-BEEF-TOP'), 'available_drift',
  'out-of-band stock edits are detected by reconciliation');
select tests.authenticate_as('gate', 'aal2');
select throws_ok($$select * from public.reconcile_stock_ledger()$$, '42501', 'HM_FORBIDDEN',
  'gate officers cannot run reconciliation');

select * from finish();
rollback;
