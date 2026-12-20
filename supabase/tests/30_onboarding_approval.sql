-- 30_onboarding_approval.sql
-- Client onboarding validation, approval with a server-signed pass, reject / suspend / reactivate,
-- staff role changes and gate-device registration.
begin;
select plan(57);
select tests.fixture();

insert into storage.objects (bucket_id, name) values
  ('documents', tests.uid('incomplete')::text || '/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.pdf');

-- ====================================================== onboarding validation (aal1)
select tests.authenticate_as('incomplete');
select is(tests.err_detail(format($$select public.submit_client_onboarding(%L)$$,
    tests.onboarding_payload('retail', tests.retail_business(), '{"consent":{"accepted":false,"version":"2026-12-v1"}}'))),
  'field:consent', 'onboarding requires explicit privacy consent');
select is(tests.err_detail(format($$select public.submit_client_onboarding(%L)$$,
    tests.onboarding_payload('retail', tests.retail_business(), '{"consent":{"accepted":true,"version":"1999-01"}}'))),
  'field:consent', 'onboarding requires the current privacy notice version');
select is(tests.err_detail($$select public.submit_client_onboarding('{"buyer_tier":"retail"}')$$),
  'field:payload', 'onboarding requires a business block');
select is(tests.err_detail(format($$select public.submit_client_onboarding(%L)$$,
    tests.onboarding_payload('retail', tests.retail_business() - 'trading_name'))),
  'field:trading_name', 'a retail client needs a trading name');
select is(tests.err_detail(format($$select public.submit_client_onboarding(%L)$$,
    tests.onboarding_payload('retail', tests.retail_business() || '{"estimated_weekly_kg":0}'))),
  'field:estimated_weekly_kg', 'weekly volume must be at least 1 kg');
select is(tests.err_detail(format($$select public.submit_client_onboarding(%L)$$,
    tests.onboarding_payload('retail', tests.retail_business(), '{"preferred_locale":"de"}'))),
  'field:preferred_locale', 'only en, rw and fr are accepted as locales');
select is(tests.err_detail(format($$select public.submit_client_onboarding(%L)$$,
    tests.onboarding_payload('wholesale', tests.wholesale_business(tests.uid('incomplete')) - 'tin_number'))),
  'field:tin_number', 'a wholesale client needs a TIN');
select is(tests.err_detail(format($$select public.submit_client_onboarding(%L)$$,
    tests.onboarding_payload('wholesale', tests.wholesale_business(tests.uid('incomplete'))
      || jsonb_build_object('rdb_or_rca_cert_path',
           tests.uid('incomplete')::text || '/cccccccc-cccc-4ccc-8ccc-cccccccccccc.pdf')))),
  'field:rdb_or_rca_cert_path', 'a document path must point at a file that really exists');

select is((select public.submit_client_onboarding(
    tests.onboarding_payload('wholesale', tests.wholesale_business(tests.uid('incomplete')))) ->> 'status'),
  'pending_approval', 'a complete wholesale onboarding is submitted for approval');
select is((select account_status::text || '/' || requested_buyer_tier::text || '/' || consent_privacy_version
             from public.profiles where id = tests.uid('incomplete')),
  'pending_approval/wholesale/2026-12-v1', 'the profile moves to pending_approval with versioned consent');
select is((select tin_number from public.business_profiles where profile_id = tests.uid('incomplete')),
  '111222333', 'the business profile is stored');
select is((select phone from public.profiles where id = tests.uid('incomplete')),
  '+250788123456', 'the phone number is stored in E.164');
select throws_ok(format($$select public.submit_client_onboarding(%L)$$,
    tests.onboarding_payload('wholesale', tests.wholesale_business(tests.uid('incomplete')))),
  '55000', 'HM_INVALID_STATE', 'a pending application cannot be resubmitted');
select tests.authenticate_as('factory', 'aal2');
select throws_ok(format($$select public.submit_client_onboarding(%L)$$,
    tests.onboarding_payload('retail', tests.retail_business())),
  '42501', 'HM_FORBIDDEN', 'staff accounts cannot submit client onboarding');

-- ================================================================== approval
select tests.authenticate_as('admin', 'aal1');
select throws_ok(format($$select public.approve_client(%L, 'wholesale', 'HMR-PN4Q-82', 'k1', %L)$$,
    tests.uid('incomplete'), repeat('C', 86)),
  '42501', 'HM_MFA_REQUIRED', 'approval needs a second factor (aal2)');
select tests.authenticate_as('finance', 'aal2');
select throws_ok(format($$select public.approve_client(%L, 'wholesale', 'HMR-PN4Q-82', 'k1', %L)$$,
    tests.uid('incomplete'), repeat('C', 86)),
  '42501', 'HM_FORBIDDEN', 'only a super admin can approve clients');
select tests.authenticate_as('admin', 'aal2');
select is(tests.err_detail(format($$select public.approve_client(%L, 'wholesale')$$, tests.uid('incomplete'))),
  'field:qr_signature', 'approval needs the server-signed pass');
select is(tests.err_detail(format($$select public.approve_client(%L, 'wholesale', 'HMR-AAA0-11', 'k1', %L)$$,
    tests.uid('incomplete'), repeat('C', 86))),
  'field:customer_code', 'a code with ambiguous characters is rejected');
select throws_ok(format($$select public.approve_client(%L, 'wholesale', 'HMR-RT7K-34', 'k1', %L)$$,
    tests.uid('incomplete'), repeat('C', 86)),
  '23505', 'HM_CODE_COLLISION', 'a duplicate customer code is rejected');
select is((select public.approve_client(tests.uid('incomplete'), 'wholesale', 'HMR-PN4Q-82', 'k1', repeat('C', 86)) ->> 'status'),
  'approved', 'approval succeeds with a server-signed pass');
select tests.clear_authentication();
select is((select account_status::text || '/' || buyer_tier::text || '/' || customer_code || '/' ||
                  (approved_by = tests.uid('admin'))::text
             from public.profiles where id = tests.uid('incomplete')),
  'approved/wholesale/HMR-PN4Q-82/true', 'the approval is recorded with its approver');
select is((select count(*) from public.notifications
            where user_id = tests.uid('incomplete') and title = 'account_approved'),
  1::bigint, 'the client is notified of the approval');
select tests.authenticate_as('admin', 'aal2');
select throws_ok(format($$select public.approve_client(%L, 'wholesale', 'HMR-PN4Q-82', 'k1', %L)$$,
    tests.uid('incomplete'), repeat('C', 86)),
  '55000', 'HM_INVALID_STATE', 'an approved account cannot be approved again');
select throws_ok(format($$select public.approve_client(%L, 'retail', 'HMR-ZZ9K-27', 'k1', %L)$$,
    tests.uid('factory'), repeat('C', 86)),
  'P0002', 'HM_NOT_FOUND', 'staff accounts are not approvable as clients');
select is(tests.err_detail(format($$select public.approve_client(%L, 'wholesale', 'HMR-ZZ9K-27', 'k1', %L)$$,
    tests.uid('pending'), repeat('C', 86))),
  'field:rdb_or_rca_cert_path', 'wholesale approval needs the registration certificate on file');
select is(tests.err_detail(format($$select public.approve_client(%L, 'hospitality', 'HMR-ZZ9K-27', 'k1', %L)$$,
    tests.uid('pending'), repeat('C', 86))),
  'field:business_license_path', 'hospitality approval needs the business licence on file');

-- ============================================================ reject and resubmit
select is(tests.err_detail(format($$select public.set_client_status(%L, 'reject')$$, tests.uid('pending'))),
  'field:reason', 'rejecting needs a reason');
select is((select public.set_client_status(tests.uid('pending'), 'reject', 'Certificate unreadable') ->> 'status'),
  'rejected', 'a pending application can be rejected');
select is((select rejection_reason from public.profiles where id = tests.uid('pending')),
  'Certificate unreadable', 'the rejection reason is stored');
select throws_ok(format($$select public.set_client_status(%L, 'reject', 'once more')$$, tests.uid('pending')),
  '55000', 'HM_INVALID_STATE', 'only pending applications can be rejected');
select is(tests.err_detail(format($$select public.set_client_status(%L, 'explode', 'x')$$, tests.uid('pending'))),
  'field:action', 'unknown actions are rejected');
select tests.authenticate_as('pending');
select is((select public.submit_client_onboarding(
    tests.onboarding_payload('retail', tests.retail_business(), '{"phone":"+250788999111"}')) ->> 'status'),
  'pending_approval', 'a rejected client can correct and resubmit');
select tests.clear_authentication();
select is((select rejection_reason from public.profiles where id = tests.uid('pending')),
  null::text, 'resubmitting clears the rejection reason');

-- ======================================================== suspend and reactivate
select tests.authenticate_as('admin', 'aal2');
select is(tests.err_detail(format($$select public.set_client_status(%L, 'suspend')$$, tests.uid('wholesale'))),
  'field:reason', 'suspending needs a reason');
select is((select public.set_client_status(tests.uid('wholesale'), 'suspend', 'Unpaid invoices') ->> 'status'),
  'suspended', 'an approved client can be suspended');
select tests.authenticate_as('wholesale');
select is(public.is_approved_client(), false, 'a suspended client is no longer an approved client');
select tests.authenticate_as('admin', 'aal2');
select is((select public.set_client_status(tests.uid('wholesale'), 'reactivate') ->> 'status'),
  'approved', 'reactivation restores the approved status with the same pass');
select throws_ok(format($$select public.set_client_status(%L, 'reactivate')$$, tests.uid('wholesale')),
  '55000', 'HM_INVALID_STATE', 'only suspended accounts can be reactivated');
select tests.authenticate_as('wholesale');
select is(public.is_approved_client(), true, 'the reactivated client can trade again');

-- ================================================================== staff roles
select tests.authenticate_as('finance', 'aal2');
select throws_ok(format($$select public.set_staff_role(%L, 'dispatcher')$$, tests.uid('retail')),
  '42501', 'HM_FORBIDDEN', 'only a super admin can assign staff roles');
select tests.authenticate_as('admin', 'aal2');
select throws_ok(format($$select public.set_staff_role(%L, 'client')$$, tests.uid('admin')),
  '42501', 'HM_FORBIDDEN', 'nobody can change their own role');
select is((select public.set_staff_role(tests.uid('retail'), 'dispatcher') ->> 'role'),
  'dispatcher', 'a client can be promoted to staff');
select tests.clear_authentication();
select is((select role::text || '/' || account_status::text || '/' || coalesce(customer_code, '-') || '/' ||
                  coalesce(qr_signature, '-')
             from public.profiles where id = tests.uid('retail')),
  'dispatcher/approved/-/-', 'promotion wipes the client pass fields');
select tests.authenticate_as('admin', 'aal2');
select is((select public.set_staff_role(tests.uid('retail'), 'client') ->> 'role'),
  'client', 'staff can be demoted back to client');
select is((select account_status::text from public.profiles where id = tests.uid('retail')),
  'incomplete_profile', 'a demoted staff member must complete onboarding as a client');
select throws_ok(format($$select public.set_staff_role(%L, 'dispatcher')$$, gen_random_uuid()),
  'P0002', 'HM_NOT_FOUND', 'unknown profiles are rejected');

-- ================================================================ gate devices
select tests.authenticate_as('factory', 'aal2');
select throws_ok($$select public.register_gate_device('Main gate')$$,
  '42501', 'HM_FORBIDDEN', 'only a super admin can register gate devices');
select tests.authenticate_as('admin', 'aal2');
select is(tests.err_detail($$select public.register_gate_device('x')$$),
  'field:device_label', 'a device needs a meaningful label');
do $$ begin perform set_config('tests.dev', public.register_gate_device('Main gate scanner')::text, true); end $$;
select ok((current_setting('tests.dev')::jsonb ->> 'device_token') ~ '^[0-9a-f]{64}$',
  'the device token is 256 random bits, shown once');
select tests.clear_authentication();
select is((select device_fingerprint_hash from public.gate_devices
            where id = (current_setting('tests.dev')::jsonb ->> 'device_id')::uuid),
  encode(extensions.digest(current_setting('tests.dev')::jsonb ->> 'device_token', 'sha256'), 'hex'),
  'only the SHA-256 of the token is stored');
select is((select count(*) from public.gate_devices
            where device_fingerprint_hash = current_setting('tests.dev')::jsonb ->> 'device_token'),
  0::bigint, 'the plaintext token is never stored');
select tests.authenticate_as('gate', 'aal2');
select is((select count(*) from public.gate_devices), 0::bigint, 'gate officers cannot list gate devices');
select tests.authenticate_as('admin', 'aal2');
select is((select count(*) from public.gate_devices), 1::bigint, 'a super admin can list gate devices');
select lives_ok(format($$select public.revoke_gate_device(%L)$$, current_setting('tests.dev')::jsonb ->> 'device_id'),
  'a super admin can revoke a device');
select is((select status::text from public.gate_devices
            where id = (current_setting('tests.dev')::jsonb ->> 'device_id')::uuid),
  'revoked', 'the device is revoked');
select throws_ok(format($$select public.revoke_gate_device(%L)$$, current_setting('tests.dev')::jsonb ->> 'device_id'),
  'P0002', 'HM_NOT_FOUND', 'a revoked device cannot be revoked twice');

-- ======================================================== customer-code generator
select matches(public.generate_customer_code(),
  '^HMR-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{2}$',
  'the generator produces valid unambiguous customer codes');

select * from finish();
rollback;
