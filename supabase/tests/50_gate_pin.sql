-- 50_gate_pin.sql
-- Gate scanner verdicts (device enrolment, minimal DTO, logging, throttling) and the delivery /
-- pickup PIN lifecycle (issue, wrong PIN, 5-attempt lockout, unlock, re-issue, completion, replay).
begin;
select plan(99);
select tests.fixture();
select tests.catalog_fixture();

create function tests.tok(p_key text) returns text language sql stable as $$ select tests.kept(p_key) ->> 'device_token' $$;
create function tests.dn(p_key text) returns text language sql stable as $$ select tests.kept('dn') ->> p_key $$;
create function tests.pin(p_key text) returns text language sql stable as $$ select tests.kept(p_key) ->> 'pin' $$;
-- a 6-digit PIN that is guaranteed to differ from the given one
create function tests.wrongof(p_pin text) returns text language sql immutable as $$
  select lpad(((p_pin::integer + 1) % 1000000)::text, 6, '0') $$;
grant execute on function tests.tok(text), tests.dn(text), tests.pin(text), tests.wrongof(text)
  to anon, authenticated, service_role;

-- ------------------------------------------------------------------ scenario setup
select tests.authenticate_as('admin', 'aal2');
select tests.keep('dev',  public.register_gate_device('Gate scanner 1'));
select tests.keep('dev2', public.register_gate_device('Gate scanner 2'));      -- revoked below
select tests.keep('dev3', public.register_gate_device('Gate scanner 3'));      -- burst-limit target
select public.revoke_gate_device((tests.kept('dev2') ->> 'device_id')::uuid);

select tests.authenticate_as('retail');
select tests.keep('op',  tests.checkout('factory_pickup', null, 'mock_irembopay', tests.cart('p_top', 3)));  -- 24,000
select tests.keep('op2', tests.checkout('factory_pickup', null, 'mock_irembopay', tests.cart('p_top', 2)));  -- 16,000
select tests.keep('od',  tests.checkout('kamonyi', 's_a', 'mock_irembopay', tests.cart('p_top', 5)));        -- 42,000 incl. delivery
select tests.authenticate_as('wholesale');
select tests.keep('ow',  tests.checkout('factory_pickup', null, 'bank_transfer', tests.cart('p_brk', 12)));  -- stays unpaid
select tests.clear_authentication();
insert into tests.ids values
  ('op',   (tests.kept('op')   ->> 'order_id')::uuid), ('op2',  (tests.kept('op2')  ->> 'order_id')::uuid),
  ('od',   (tests.kept('od')   ->> 'order_id')::uuid), ('ow',   (tests.kept('ow')   ->> 'order_id')::uuid),
  ('dev',  (tests.kept('dev')  ->> 'device_id')::uuid), ('dev3', (tests.kept('dev3') ->> 'device_id')::uuid);

select tests.authenticate_as_service();
select public.confirm_order_payment(tests.uid('op'),  'mock_irembopay', 'evt-g1', 'REF-G1', 24000);
select public.confirm_order_payment(tests.uid('op2'), 'mock_irembopay', 'evt-g2', 'REF-G2', 16000);
select public.confirm_order_payment(tests.uid('od'),  'mock_irembopay', 'evt-g3', 'REF-G3', 42000);
select tests.clear_authentication();
update public.orders set order_status = 'ready_for_pickup' where id in (tests.uid('op'), tests.uid('op2'));
update public.orders set order_status = 'out_for_delivery' where id = tests.uid('od');
select tests.keep('dn', jsonb_build_object(
  'op',  (select delivery_number from public.orders where id = tests.uid('op')),
  'op2', (select delivery_number from public.orders where id = tests.uid('op2')),
  'od',  (select delivery_number from public.orders where id = tests.uid('od'))));

-- client states the gate has to tell apart
update public.profiles set customer_code = 'HMR-PN4K-56', qr_key_id = 'k1', qr_signature = repeat('C', 86)
 where id = tests.uid('pending');
update public.business_profiles set vehicle_plates = array['RAB 123 A', 'RAC 456 B'] where profile_id = tests.uid('retail');
update public.profiles set account_status = 'suspended' where id = tests.uid('wholesale');

-- ================================================================== gate verdicts
select tests.authenticate_as('gate', 'aal2');
select tests.keep('v1', public.verify_gate_code(tests.tok('dev'), 'HMR-RT7K-34', 'entry', 'qr', 'rab 123 a', 'first scan'));
select is(tests.kept('v1') ->> 'verdict', 'verified', 'an approved client is verified at the gate');
select is(tests.kept('v1') ->> 'display_name', 'Retail Shop', 'the verdict shows the trading name');
select is(tests.kept('v1') ->> 'tier', 'retail', 'the verdict shows the buyer tier');
select is((select array_agg(k order by k) from jsonb_object_keys(tests.kept('v1')) k),
  array['avatar_path', 'display_name', 'pickups', 'plates', 'tier', 'verdict'],
  'the verdict is a minimal DTO (no TIN, phone, address, email or document paths)');
select is(tests.kept('v1') -> 'plates', '["RAB 123 A", "RAC 456 B"]'::jsonb, 'registered vehicle plates are shown for comparison');
select is((select count(*) from jsonb_array_elements(tests.kept('v1') -> 'pickups') e
            where e ->> 'delivery_number' in (tests.dn('op'), tests.dn('op2'))), 2::bigint,
  'ready factory pickups are listed for the gate');
select is(jsonb_array_length(tests.kept('v1') -> 'pickups'), 2, 'a delivery-channel order is never listed as a gate pickup');
select is(public.verify_gate_code(tests.tok('dev'), '  hmr-rt7k-34 ', 'exit', 'manual_code') ->> 'verdict', 'verified',
  'typed codes are trimmed and case-insensitive');
select is(public.verify_gate_code(tests.tok('dev'), 'HMR-ZZZZ-99', 'entry', 'qr'), '{"verdict": "invalid"}'::jsonb,
  'an unknown code is invalid and reveals nothing else');
select is(public.verify_gate_code(tests.tok('dev'), 'garbage code', 'entry', 'manual_code') ->> 'verdict', 'invalid',
  'a malformed code is invalid');
select is(public.verify_gate_code(tests.tok('dev'), 'HMR-PN4K-56', 'entry', 'qr') ->> 'verdict', 'pending',
  'a client still awaiting approval gets the amber verdict');
select tests.keep('v_blocked', public.verify_gate_code(tests.tok('dev'), 'HMR-WH5P-67', 'entry', 'qr'));
select is(tests.kept('v_blocked') ->> 'verdict', 'blocked', 'a suspended client is blocked');
select is(jsonb_array_length(tests.kept('v_blocked') -> 'pickups'), 0, 'a blocked client gets no pickup list');

-- every scan is written to the immutable gate log
select tests.clear_authentication();
select is((select count(*) from public.gate_logs where device_id = tests.uid('dev')), 6::bigint,
  'every scan is logged, including invalid ones');
select is((select count(*) from public.gate_logs
            where device_id = tests.uid('dev') and result = 'invalid' and client_id is null), 2::bigint,
  'invalid scans are logged without a client');
select is((select vehicle_plate from public.gate_logs where note = 'first scan'), 'RAB 123 A',
  'the vehicle plate is normalised before it is logged');
select is((select scanned_by from public.gate_logs where note = 'first scan'), tests.uid('gate'),
  'the officer who scanned is recorded');
select is((select code_entered from public.gate_logs where code_entered like 'GARBAGE%'), 'GARBAGE CODE',
  'the typed code is logged in normalised form');
select ok((select last_sync_at is not null from public.gate_devices where id = tests.uid('dev')),
  'a scan stamps the device last_sync_at');

-- device enrolment is mandatory
select tests.authenticate_as('gate', 'aal2');
select throws_ok($$select public.verify_gate_code(repeat('a', 64), 'HMR-RT7K-34', 'entry')$$,
  '42501', 'HM_DEVICE_NOT_AUTHORIZED', 'an unknown device token is refused');
select throws_ok($$select public.verify_gate_code('short', 'HMR-RT7K-34', 'entry')$$,
  '42501', 'HM_DEVICE_NOT_AUTHORIZED', 'a malformed device token is refused');
select throws_ok($$select public.verify_gate_code(null, 'HMR-RT7K-34', 'entry')$$,
  '42501', 'HM_DEVICE_NOT_AUTHORIZED', 'a missing device token is refused');
select throws_ok(format($$select public.verify_gate_code(%L, 'HMR-RT7K-34', 'entry')$$, tests.tok('dev2')),
  '42501', 'HM_DEVICE_NOT_AUTHORIZED', 'a revoked device is refused');

-- who may call it
select tests.authenticate_as('finance', 'aal2');
select throws_ok(format($$select public.verify_gate_code(%L, 'HMR-RT7K-34', 'entry')$$, tests.tok('dev')),
  '42501', 'HM_FORBIDDEN', 'finance staff cannot use the gate RPC');
select tests.authenticate_as('dispatcher', 'aal2');
select throws_ok(format($$select public.verify_gate_code(%L, 'HMR-RT7K-34', 'entry')$$, tests.tok('dev')),
  '42501', 'HM_FORBIDDEN', 'dispatchers cannot use the gate RPC');
select tests.authenticate_as('retail');
select throws_ok(format($$select public.verify_gate_code(%L, 'HMR-RT7K-34', 'entry')$$, tests.tok('dev')),
  '42501', 'HM_FORBIDDEN', 'clients cannot use the gate RPC');
select tests.authenticate_as('gate', 'aal1');
select throws_ok(format($$select public.verify_gate_code(%L, 'HMR-RT7K-34', 'entry')$$, tests.tok('dev')),
  '42501', 'HM_MFA_REQUIRED', 'a gate officer needs a second factor (aal2)');
select tests.authenticate_as_anon();
select throws_ok(format($$select public.verify_gate_code(%L, 'HMR-RT7K-34', 'entry')$$, tests.tok('dev')),
  '42501', null, 'anonymous callers cannot reach the gate RPC');

-- input validation
select tests.authenticate_as('gate', 'aal2');
select is(tests.err_detail(format($$select public.verify_gate_code(%L, 'HMR-RT7K-34', 'entry', 'qr', '<b>x</b>')$$, tests.tok('dev'))),
  'field:vehicle_plate', 'a malformed vehicle plate is rejected');
select is(tests.err_detail(format($$select public.verify_gate_code(%L, 'HMR-RT7K-34', 'entry', 'offline_sync')$$, tests.tok('dev'))),
  'field:method', 'online calls cannot claim the offline-sync method');
select throws_ok($$select public.verify_gate_code(repeat('a', 64), 'HMR-RT7K-34', 'sideways')$$,
  '22P02', null, 'an unknown direction is rejected');

-- burst throttle: 20 invalid scans in a minute lock the device out (per device)
select tests.clear_authentication();
insert into public.gate_logs (device_id, code_entered, direction, result, verification_method, scanned_by)
select tests.uid('dev3'), 'BAD' || g, 'entry', 'invalid', 'manual_code', tests.uid('gate') from generate_series(1, 20) g;
select tests.authenticate_as('gate', 'aal2');
select throws_ok(format($$select public.verify_gate_code(%L, 'HMR-RT7K-34', 'entry')$$, tests.tok('dev3')),
  '54000', 'HM_RATE_LIMITED', 'a device that scans 20 bad codes in a minute is throttled');
select lives_ok(format($$select public.verify_gate_code(%L, 'HMR-RT7K-34', 'entry')$$, tests.tok('dev')),
  'the throttle only affects the offending device');

select tests.clear_authentication();
update public.profiles set account_status = 'approved' where id = tests.uid('wholesale');

-- ======================================================= PIN: storage and issuing
select is((select count(*) from unnest(array['anon', 'authenticated', 'service_role']) r
            where has_table_privilege(r, 'public.order_pin_secrets', 'select')), 0::bigint,
  'no API role can read the PIN hashes');
select is((select count(*) from information_schema.columns
            where table_schema = 'public' and table_name = 'orders' and column_name like '%pin_hash%'), 0::bigint,
  'the realtime-published orders table carries no PIN hash');

select tests.authenticate_as('retail');
select tests.keep('pin1', public.issue_delivery_pin(tests.uid('op')));
select matches(tests.pin('pin1'), '^[0-9]{6}$', 'the client receives a 6-digit PIN');
select is(tests.kept('pin1') ->> 'delivery_number', tests.dn('op'), 'the PIN is tied to the order''s delivery number');
select throws_ok($$select pin_hash from public.order_pin_secrets$$, '42501', null, 'clients cannot read PIN hashes');
select tests.authenticate_as('dispatcher', 'aal2');
select throws_ok($$select pin_hash from public.order_pin_secrets$$, '42501', null, 'staff cannot read PIN hashes either');
select tests.clear_authentication();
select matches((select pin_hash from public.order_pin_secrets where order_id = tests.uid('op')),
  '^\$2[abxy]\$10\$', 'only a salted bcrypt (cost 10) hash is stored');
select ok((select delivery_pin_issued_at is not null and delivery_pin_failed_attempts = 0
             from public.orders where id = tests.uid('op')), 'issuing stamps the order and resets the counter');

-- defence in depth: even if a SELECT grant were ever added by mistake, RLS (no policy) hides every row
select is((select relrowsecurity from pg_class where oid = 'public.order_pin_secrets'::regclass), true,
  'RLS is enabled on the PIN secrets table');
select is((select count(*) from pg_policies where schemaname = 'public' and tablename = 'order_pin_secrets'), 0::bigint,
  'the PIN secrets table has no policy at all (default deny)');
select is((select count(*) from public.order_pin_secrets), 1::bigint,
  'precondition for the RLS probe: exactly one stored hash exists');
grant select on public.order_pin_secrets to authenticated;
select tests.authenticate_as('retail');
select is((select count(*) from public.order_pin_secrets), 0::bigint,
  'RLS hides the hashes from the owning client even if SELECT were granted');
select tests.authenticate_as('dispatcher', 'aal2');
select is((select count(*) from public.order_pin_secrets), 0::bigint,
  'RLS hides the hashes from staff even if SELECT were granted');
select tests.clear_authentication();
revoke select on public.order_pin_secrets from authenticated;
select is((select count(*) from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'order_pin_secrets'), 0::bigint,
  'the PIN secrets table is not in the realtime publication');
select is((select count(*) from pg_publication_tables p
             join information_schema.columns c on c.table_schema = p.schemaname and c.table_name = p.tablename
            where p.pubname = 'supabase_realtime' and c.column_name ~ '(pin_hash|signature|secret|password)'), 0::bigint,
  'no realtime-published table carries a hash or secret column');

select tests.authenticate_as('wholesale');
select throws_ok(format($$select public.issue_delivery_pin(%L)$$, tests.uid('op')),
  'P0002', 'HM_NOT_FOUND', 'a client cannot issue a PIN for someone else''s order');
select throws_ok(format($$select public.issue_delivery_pin(%L)$$, tests.uid('ow')),
  '55000', 'HM_INVALID_STATE', 'a PIN cannot be issued for an unpaid order');
select tests.authenticate_as('dispatcher', 'aal2');
select throws_ok(format($$select public.issue_delivery_pin(%L)$$, tests.uid('op')),
  '42501', 'HM_FORBIDDEN', 'staff cannot issue customer PINs');

-- re-issuing replaces the PIN (loop only guards the 1-in-a-million repeat so the test never flakes)
select tests.authenticate_as('retail');
do $$
declare v jsonb;
begin
  loop
    v := public.issue_delivery_pin(tests.uid('op'));
    exit when v ->> 'pin' <> tests.pin('pin1');
  end loop;
  perform tests.keep('pin2', v);
end $$;

-- ================================================= PIN: wrong attempts and channels
select tests.authenticate_as('gate', 'aal2');
select is(public.verify_delivery_pin(tests.dn('op'), tests.pin('pin1'), tests.tok('dev')),
  '{"result": "wrong_pin", "attempts_left": 4}'::jsonb, 're-issuing invalidated the previous PIN (attempt 1 of 5)');
select tests.clear_authentication();
select is((select delivery_pin_failed_attempts from public.orders where id = tests.uid('op')), 1,
  'a wrong PIN is counted and the count is kept (the function returns instead of raising)');

select tests.authenticate_as('dispatcher', 'aal2');
select is(public.verify_delivery_pin(tests.dn('op'), tests.pin('pin2')) ->> 'result', 'wrong_channel',
  'dispatchers cannot complete factory pickups (even with the right PIN)');
select tests.authenticate_as('gate', 'aal2');
select is(public.verify_delivery_pin(tests.dn('od'), '123456', tests.tok('dev')) ->> 'result', 'wrong_channel',
  'gate officers cannot complete deliveries');
select tests.clear_authentication();
select is((select order_status::text || '/' || delivery_pin_failed_attempts from public.orders where id = tests.uid('op')),
  'ready_for_pickup/1', 'a wrong-channel attempt neither completes the order nor burns an attempt');

select tests.authenticate_as('gate', 'aal2');
select is(tests.err_detail(format($$select public.verify_delivery_pin('ABC', '123456', %L)$$, tests.tok('dev'))),
  'field:delivery_number', 'a malformed delivery number is rejected');
select is(tests.err_detail(format($$select public.verify_delivery_pin(%L, '12345', %L)$$, tests.dn('op'), tests.tok('dev'))),
  'field:pin', 'a PIN must be exactly 6 digits');
select is(tests.err_detail(format($$select public.verify_delivery_pin(%L, 'abcdef', %L)$$, tests.dn('op'), tests.tok('dev'))),
  'field:pin', 'a PIN must be numeric');
select is(public.verify_delivery_pin('HMR-DEL-2026-99999', '123456', tests.tok('dev')), '{"result": "not_found"}'::jsonb,
  'an unknown delivery number is reported as not found');
select is(public.verify_delivery_pin(' ' || lower(tests.dn('op')) || ' ', tests.wrongof(tests.pin('pin2')), tests.tok('dev')),
  '{"result": "wrong_pin", "attempts_left": 3}'::jsonb, 'typed delivery numbers are trimmed and case-insensitive (attempt 2 of 5)');
select throws_ok(format($$select public.verify_delivery_pin(%L, '123456')$$, tests.dn('op')),
  '42501', 'HM_DEVICE_NOT_AUTHORIZED', 'gate PIN checks need an enrolled device');
select throws_ok(format($$select public.verify_delivery_pin(%L, '123456', %L)$$, tests.dn('op'), tests.tok('dev2')),
  '42501', 'HM_DEVICE_NOT_AUTHORIZED', 'a revoked device cannot verify PINs');
select tests.authenticate_as('finance', 'aal2');
select throws_ok(format($$select public.verify_delivery_pin(%L, '123456')$$, tests.dn('op')),
  '42501', 'HM_FORBIDDEN', 'finance staff cannot verify PINs');
select tests.authenticate_as('retail');
select throws_ok(format($$select public.verify_delivery_pin(%L, '123456')$$, tests.dn('op')),
  '42501', 'HM_FORBIDDEN', 'clients cannot verify PINs');
select tests.authenticate_as('gate', 'aal1');
select throws_ok(format($$select public.verify_delivery_pin(%L, '123456', %L)$$, tests.dn('op'), tests.tok('dev')),
  '42501', 'HM_MFA_REQUIRED', 'gate PIN checks need a second factor');

-- ================================================================ PIN: lockout
select tests.authenticate_as('gate', 'aal2');
select is(public.verify_delivery_pin(tests.dn('op'), tests.wrongof(tests.pin('pin2')), tests.tok('dev')) ->> 'attempts_left', '2',
  'third wrong PIN: 2 attempts left');
select is(public.verify_delivery_pin(tests.dn('op'), tests.wrongof(tests.pin('pin2')), tests.tok('dev')) ->> 'attempts_left', '1',
  'fourth wrong PIN: 1 attempt left');
select is(public.verify_delivery_pin(tests.dn('op'), tests.wrongof(tests.pin('pin2')), tests.tok('dev')) ->> 'result', 'locked',
  'the fifth wrong PIN locks verification');
select is(public.verify_delivery_pin(tests.dn('op'), tests.pin('pin2'), tests.tok('dev')) ->> 'result', 'locked',
  'even the correct PIN is refused while the order is locked');
select tests.clear_authentication();
select is((select order_status::text || '/' || delivery_pin_failed_attempts || '/' || (delivery_pin_locked_at is not null)::text
             from public.orders where id = tests.uid('op')),
  'ready_for_pickup/5/true', 'a locked order stays undelivered with its counter at 5');
select is((select count(*) from public.notifications where title = 'delivery_pin_locked' and body = tests.dn('op')),
  (select count(*) from public.profiles where role in ('super_admin', 'dispatcher') and account_status = 'approved'),
  'the lockout alerts every approved dispatcher and super admin');
select is((select count(*) from public.notifications
            where title = 'delivery_pin_locked' and body = tests.dn('op')
              and user_id in (tests.uid('dispatcher'), tests.uid('admin'), tests.uid('admin2'))), 3::bigint,
  'including the fixture dispatcher and both fixture super admins');
select is((select count(*) from public.notifications
            where title = 'delivery_pin_locked'
              and user_id in (tests.uid('finance'), tests.uid('factory'), tests.uid('gate'), tests.uid('retail'))), 0::bigint,
  'nobody else is alerted');
select is((select count(*) from public.audit_logs where action = 'pin_locked' and entity_id = tests.uid('op')::text), 1::bigint,
  'the lockout is audited');

select tests.authenticate_as('retail');
select throws_ok(format($$select public.issue_delivery_pin(%L)$$, tests.uid('op')),
  '55000', 'HM_PIN_LOCKED', 'a client cannot re-issue a PIN while the order is locked');
select tests.authenticate_as('gate', 'aal2');
select throws_ok(format($$select public.unlock_delivery_pin(%L)$$, tests.uid('op')),
  '42501', 'HM_FORBIDDEN', 'gate officers cannot unlock a PIN');
select tests.authenticate_as('finance', 'aal2');
select throws_ok(format($$select public.unlock_delivery_pin(%L)$$, tests.uid('op')),
  '42501', 'HM_FORBIDDEN', 'finance staff cannot unlock a PIN');
select tests.authenticate_as('dispatcher', 'aal1');
select throws_ok(format($$select public.unlock_delivery_pin(%L)$$, tests.uid('op')),
  '42501', 'HM_MFA_REQUIRED', 'unlocking needs a second factor');
select tests.authenticate_as('dispatcher', 'aal2');
select lives_ok(format($$select public.unlock_delivery_pin(%L, 'customer present at gate')$$, tests.uid('op')),
  'a dispatcher can unlock a PIN');
select tests.clear_authentication();
select is((select (delivery_pin_locked_at is null)::text || '/' || delivery_pin_failed_attempts || '/' || (delivery_pin_issued_at is null)::text
             from public.orders where id = tests.uid('op')),
  'true/0/true', 'unlocking clears the lock, the counter and the issued PIN');
select is((select count(*) from public.order_pin_secrets where order_id = tests.uid('op')), 0::bigint,
  'the old hash is deleted so a fresh PIN has to be issued');
select is((select after_state ->> 'note' from public.audit_logs
            where action = 'pin_unlocked' and entity_id = tests.uid('op')::text), 'customer present at gate',
  'the unlock is audited with its note');
select is((select count(*) from public.notifications
            where user_id = tests.uid('retail') and title = 'delivery_pin_reset' and body = tests.dn('op')), 1::bigint,
  'the customer is told to issue a new PIN');
select tests.authenticate_as('gate', 'aal2');
select is(public.verify_delivery_pin(tests.dn('op'), tests.pin('pin2'), tests.tok('dev')) ->> 'result', 'pin_not_issued',
  'the old PIN no longer works after an unlock');
select tests.authenticate_as('dispatcher', 'aal2');
select throws_ok(format($$select public.unlock_delivery_pin(%L)$$, tests.uid('op')),
  '55000', 'HM_INVALID_STATE', 'only a locked order can be unlocked');
select throws_ok(format($$select public.unlock_delivery_pin(%L)$$, gen_random_uuid()),
  'P0002', 'HM_NOT_FOUND', 'unlocking an unknown order fails');

-- ============================================================ PIN: completion
select tests.authenticate_as('retail');
select tests.keep('pin3', public.issue_delivery_pin(tests.uid('op')));
select tests.authenticate_as('gate', 'aal2');
select is(public.verify_delivery_pin(tests.dn('op'), tests.pin('pin3'), tests.tok('dev')), '{"result": "ok"}'::jsonb,
  'the right PIN completes the pickup');
select tests.clear_authentication();
select is((select order_status::text from public.orders where id = tests.uid('op')), 'delivered',
  'the order is marked delivered');
select is((select verification_method::text || '/' || direction::text || '/' || result::text || '/' || device_id::text
             from public.gate_logs where order_id = tests.uid('op')),
  'manual_code/exit/verified/' || tests.uid('dev')::text, 'a gate-device completion is logged as an exit event with its device');
select is((select count(*) from public.audit_logs where action = 'pin_verified' and entity_id = tests.uid('op')::text), 1::bigint,
  'the completion is audited');
select tests.authenticate_as('gate', 'aal2');
select is(public.verify_delivery_pin(tests.dn('op'), tests.pin('pin3'), tests.tok('dev')) ->> 'result', 'invalid_state',
  'a used PIN cannot be replayed');
select tests.authenticate_as('retail');
select throws_ok(format($$select public.issue_delivery_pin(%L)$$, tests.uid('op')),
  '55000', 'HM_INVALID_STATE', 'a delivered order cannot get a new PIN');
select tests.authenticate_as('gate', 'aal2');
select is((select array_agg(e ->> 'delivery_number')
             from jsonb_array_elements(public.verify_gate_code(tests.tok('dev'), 'HMR-RT7K-34', 'entry', 'qr') -> 'pickups') e),
  array[tests.dn('op2')], 'a collected pickup disappears from the gate screen');

-- deliveries are completed by dispatchers; a super admin may complete either channel
select tests.authenticate_as('retail');
select tests.keep('pin_od',  public.issue_delivery_pin(tests.uid('od')));
select tests.keep('pin_op2', public.issue_delivery_pin(tests.uid('op2')));
select tests.authenticate_as('dispatcher', 'aal2');
select is(public.verify_delivery_pin(tests.dn('od'), tests.wrongof(tests.pin('pin_od'))),
  '{"result": "wrong_pin", "attempts_left": 4}'::jsonb, 'deliveries get the same attempt counting');
select is(public.verify_delivery_pin(tests.dn('od'), tests.pin('pin_od')), '{"result": "ok"}'::jsonb,
  'a dispatcher completes a delivery with the right PIN');
select tests.clear_authentication();
select is((select order_status::text from public.orders where id = tests.uid('od')), 'delivered',
  'the delivery is marked delivered');
select is((select count(*) from public.gate_logs where order_id = tests.uid('od')), 0::bigint,
  'only gate-device completions are written to the gate log');
select tests.authenticate_as('admin', 'aal2');
select is(public.verify_delivery_pin(tests.dn('op2'), tests.pin('pin_op2')), '{"result": "ok"}'::jsonb,
  'a super admin can complete either channel without a device');

select * from finish();
rollback;
