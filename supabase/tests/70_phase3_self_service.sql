-- 70_phase3_self_service.sql
-- Contact mirroring, the locked pass photo, reviewed business changes, self-service delivery details and
-- reactivation after suspension.
begin;
select plan(27);
select tests.fixture();

-- ============================================================ contact mirroring
insert into auth.users (id, aud, role, phone, phone_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
values ('11111111-1111-4111-8111-111111111111', 'authenticated', 'authenticated', '250781000001', now(), '{}', '{}', now(), now());
update public.profiles set email = 'shop@contact.test' where id = '11111111-1111-4111-8111-111111111111';

update auth.users set phone = phone, email = email where id = '11111111-1111-4111-8111-111111111111';
select is((select email from public.profiles where id = '11111111-1111-4111-8111-111111111111'),
  'shop@contact.test', 'an unrelated Auth update keeps the contact email');
update auth.users set phone = '250781000002' where id = '11111111-1111-4111-8111-111111111111';
select is((select phone || ' ' || email from public.profiles where id = '11111111-1111-4111-8111-111111111111'),
  '+250781000002 shop@contact.test', 'a new verified phone is mirrored without touching the email');
update auth.users set email = 'Verified@Humura.test' where id = '11111111-1111-4111-8111-111111111111';
select is((select email from public.profiles where id = '11111111-1111-4111-8111-111111111111'),
  'verified@humura.test', 'a verified Auth email replaces the contact email');

-- =================================================================== pass photo
select tests.authenticate_as('retail');
select throws_ok(format($$update public.profiles set avatar_url = %L where id = %L$$,
    tests.uid('retail')::text || '/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.webp', tests.uid('retail')),
  '42501', null, 'a client cannot swap the pass photo directly');
select lives_ok(format($$update public.profiles set preferred_locale = 'fr' where id = %L$$, tests.uid('retail')),
  'the language preference stays editable');

-- ============================================================= reviewed changes
select tests.authenticate_as_anon();
select throws_ok($$select public.request_business_review('{}')$$, '42501', null, 'anonymous callers cannot request a review');
select tests.authenticate_as('pending');
select throws_ok(format($$select public.request_business_review(%L)$$,
    tests.onboarding_payload('wholesale', tests.wholesale_business(tests.uid('pending')))),
  '42501', 'HM_FORBIDDEN', 'only approved clients can request a review');

select tests.authenticate_as('retail');
select throws_ok(format($$select public.request_business_review(%L)$$,
    tests.onboarding_payload('retail',
      tests.retail_business() || '{"trading_name":"Retail Shop","entity_type":"individual_shop"}')),
  '55000', 'HM_NOTHING_TO_REVIEW', 'a review needs a sensitive change');
select is(tests.err_detail(format($$select public.request_business_review(%L)$$,
    tests.onboarding_payload('wholesale', tests.wholesale_business(tests.uid('retail')) - 'tin_number'))),
  'field:tin_number', 'an incomplete change is rejected by the onboarding rules');
select is((select account_status::text from public.profiles where id = tests.uid('retail')),
  'approved', 'a rejected change leaves the account approved');
select is(tests.err_detail(format($$select public.request_business_review(%L)$$,
    tests.onboarding_payload('retail', tests.retail_business(), jsonb_build_object('avatar_path',
      tests.uid('retail')::text || '/dddddddd-dddd-4ddd-8ddd-dddddddddddd.webp')))),
  'field:avatar_path', 'a new photo must have been uploaded');

select tests.clear_authentication();
insert into storage.objects (bucket_id, name)
  values ('avatars', tests.uid('retail')::text || '/dddddddd-dddd-4ddd-8ddd-dddddddddddd.webp');
select tests.authenticate_as('retail');
select is((select public.request_business_review(tests.onboarding_payload('retail', tests.retail_business(),
      jsonb_build_object('avatar_path', tests.uid('retail')::text || '/dddddddd-dddd-4ddd-8ddd-dddddddddddd.webp')))
    ->> 'status'),
  'pending_approval', 'a sensitive change goes back to review');
select is(public.is_approved_client(), false, 'ordering is paused while the change is reviewed');
select tests.clear_authentication();
select is((select concat_ws(' ', account_status, buyer_tier, customer_code, (qr_signature = repeat('A', 86))::text,
                            (avatar_url like '%/dddddddd-%')::text)
             from public.profiles where id = tests.uid('retail')),
  'pending_approval retail HMR-RT7K-34 true true', 'the code and pass signature are kept during review');
select tests.authenticate_as('admin', 'aal2');
select is((select public.approve_client(tests.uid('retail'), 'retail') ->> 'customer_code'),
  'HMR-RT7K-34', 'approving the change re-activates the same pass');

-- ================================================== self-service delivery details
select tests.authenticate_as('wholesale');
select is((select public.update_my_delivery_details(jsonb_build_object(
      'district', 'Gasabo', 'sector', 'Remera', 'cell', 'Rukiri', 'secondary_phone', '+250788000111',
      'billing_email', 'Accounts@Wholesale.test', 'transport_type', 'own_refrigerated_truck',
      'vehicle_plates', jsonb_build_array('rac 123 a'), 'estimated_weekly_kg', 750,
      'trading_name', 'Ignored Name')) ->> 'status'),
  'approved', 'delivery details update without a review');
select is((select concat_ws('|', district, array_to_string(vehicle_plates, ','), billing_email, trading_name)
             from public.business_profiles where profile_id = tests.uid('wholesale')),
  'Gasabo|RAC 123 A|accounts@wholesale.test|Wholesale Co', 'details are stored; the business name is unchanged');
select is(tests.err_detail($$select public.update_my_delivery_details('{"district":"Gasabo","sector":"Remera","cell":"Rukiri","estimated_weekly_kg":10}')$$),
  'field:secondary_phone', 'the tier still needs its required contact details');
select tests.authenticate_as('incomplete');
select throws_ok($$select public.update_my_delivery_details('{"district":"Gasabo"}')$$,
  '42501', 'HM_FORBIDDEN', 'unfinished applications use onboarding instead');
select tests.authenticate_as('pending');
select throws_ok($$select public.update_my_delivery_details('{"district":"Gasabo"}')$$,
  '42501', 'HM_FORBIDDEN', 'applications under review cannot be edited here');
select tests.authenticate_as('factory', 'aal2');
select throws_ok($$select public.update_my_delivery_details('{"district":"Gasabo"}')$$,
  '42501', 'HM_FORBIDDEN', 'staff have no delivery details');
select tests.authenticate_as_anon();
select throws_ok($$select public.update_my_delivery_details('{}')$$, '42501', null, 'anonymous callers are refused');

-- ================================================================= reactivation
select tests.authenticate_as('admin', 'aal2');
select is((select public.set_client_status(tests.uid('retail'), 'suspend', 'Unpaid invoices') ->> 'status'),
  'suspended', 'an approved client can be suspended');
select is((select public.set_client_status(tests.uid('retail'), 'reactivate') ->> 'status'),
  'approved', 'an unchanged account reactivates as approved');
select tests.clear_authentication();
update public.profiles set approved_at = now() - interval '1 day' where id = tests.uid('wholesale');
insert into storage.objects (bucket_id, name)
  values ('documents', tests.uid('wholesale')::text || '/eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee.pdf');
select tests.authenticate_as('wholesale');
select is((select public.request_business_review(tests.onboarding_payload('wholesale',
      tests.wholesale_business(tests.uid('wholesale'))
        || jsonb_build_object('rdb_or_rca_cert_path', tests.uid('wholesale')::text || '/eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee.pdf')))
    ->> 'status'), 'pending_approval', 'a new certificate goes back to review');
select tests.authenticate_as('admin', 'aal2');
select is((select public.set_client_status(tests.uid('wholesale'), 'suspend', 'Checking documents') ->> 'status'),
  'suspended', 'an application under review can be suspended');
select is((select public.set_client_status(tests.uid('wholesale'), 'reactivate') ->> 'status'),
  'pending_approval', 'reactivating does not approve unreviewed changes');

select * from finish();
rollback;
