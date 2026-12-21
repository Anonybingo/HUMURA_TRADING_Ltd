-- 20_identity_rls.sql
-- Who can see and change what: role x assurance-level (aal1 / aal2) matrix, column grants,
-- forged JWT claims, suspended staff, notifications and private storage.
begin;
select plan(48);
select tests.fixture();

-- owner-level fixtures used by the visibility checks
insert into public.slaughter_batches (batch_code, meat_type_id, handling_status, intake_date, slaughter_at,
    expires_at, animal_count, inspection_ref, created_by)
  values ('B-RLS-0001', (select id from public.meat_types where slug = 'beef'), 'halal_certified', current_date,
          now(), now() + interval '5 days', 3, 'INSP-RLS-1', tests.uid('factory'));
insert into public.products (meat_type_id, batch_id, slug, sku, category, name_en, name_rw, name_fr,
    retail_price_rwf, wholesale_price_rwf, hospitality_price_rwf)
  values ((select id from public.meat_types where slug = 'beef'),
          (select id from public.slaughter_batches where batch_code = 'B-RLS-0001'),
          'rls-beef-cut', 'RLS-BEEF-1', 'primal_cut', 'Cut', 'Cut', 'Cut', 8000, 7000, 7500);
insert into public.notifications (user_id, title, body) values
  (tests.uid('retail'),  'welcome', 'hello retail'),
  (tests.uid('pending'), 'welcome', 'hello pending');
insert into storage.objects (bucket_id, name) values
  ('documents', tests.uid('retail')::text    || '/11111111-1111-4111-8111-111111111111.pdf'),
  ('documents', tests.uid('wholesale')::text || '/22222222-2222-4222-8222-222222222222.pdf');

-- ===================================================================== anonymous
select tests.authenticate_as_anon();
select throws_ok($$select count(*) from public.profiles$$, '42501', null, 'anon cannot read profiles');
select throws_ok($$select count(*) from public.orders$$, '42501', null, 'anon cannot read orders');
select throws_ok($$select count(*) from public.meat_types$$, '42501', null, 'anon cannot read reference data directly');
select throws_ok($$select public.get_catalog()$$, '42501', null, 'anon cannot call the priced catalogue');

-- ============================================================ brand-new client (aal1)
select tests.authenticate_as('incomplete');
select is((select count(*) from public.profiles), 1::bigint, 'a new client sees exactly one profile: their own');
select is((select count(*) from public.business_profiles), 0::bigint, 'a client cannot read other businesses KYC data');
select is((select count(*) from public.app_settings), 0::bigint, 'clients cannot read app settings');
select is((select count(*) from public.audit_logs), 0::bigint, 'clients cannot read the audit log');
select cmp_ok((select count(*) from public.meat_types), '>=', 4::bigint, 'any signed-in user can read the active species list');
select is((select count(*) from public.products), 0::bigint, 'clients cannot read the products table directly');
select is((select count(*) from public.slaughter_batches), 0::bigint, 'clients cannot read slaughter batches');

-- ======================================================= approved client: column grants
select tests.authenticate_as('retail');
select throws_ok(format($$update public.profiles set role = 'super_admin' where id = %L$$, tests.uid('retail')),
  '42501', null, 'a client cannot change their own role');
select throws_ok(format($$update public.profiles set account_status = 'approved' where id = %L$$, tests.uid('retail')),
  '42501', null, 'a client cannot change their own account status');
select throws_ok(format($$update public.profiles set buyer_tier = 'hospitality' where id = %L$$, tests.uid('retail')),
  '42501', null, 'a client cannot change their own buyer tier');
select throws_ok(format($$update public.profiles set customer_code = 'HMR-ZZZZ-99' where id = %L$$, tests.uid('retail')),
  '42501', null, 'a client cannot change their own customer code');
select lives_ok(format($$update public.profiles set full_name = 'Renamed Retail' where id = %L$$, tests.uid('retail')),
  'a client may update their own display name');
select is((select full_name from public.profiles where id = tests.uid('retail')), 'Renamed Retail',
  'the display name change is stored');
select lives_ok(format($$update public.profiles set full_name = 'Hacked' where id = %L$$, tests.uid('wholesale')),
  'updating someone elses profile is silently a no-op');
select throws_ok($$insert into public.profiles (id, role) values (gen_random_uuid(), 'super_admin')$$,
  '42501', null, 'clients cannot insert profiles');
select throws_ok(format($$delete from public.profiles where id = %L$$, tests.uid('retail')),
  '42501', null, 'clients cannot delete profiles');

select tests.authenticate_as('admin', 'aal2');
select is((select full_name from public.profiles where id = tests.uid('wholesale')), 'Wholesale',
  'the other clients profile is untouched');

-- ================================================ forged claims and user_metadata edits
select tests.authenticate_with_claims('retail', '{"aal":"aal2","user_metadata":{"role":"super_admin"},"app_metadata":{"role":"super_admin"}}');
select is(public.current_staff_role()::text, null::text, 'forged role claims inside the JWT grant nothing');
select throws_ok($$select public.generate_customer_code()$$, '42501', 'HM_FORBIDDEN', 'forged claims cannot reach admin RPCs');
select is((select count(*) from public.audit_logs), 0::bigint, 'forged claims cannot read the audit log');

select tests.clear_authentication();
update auth.users set raw_user_meta_data = '{"role":"super_admin","account_status":"approved","buyer_tier":"hospitality"}'::jsonb
 where id = tests.uid('incomplete');
select is((select role::text || '/' || account_status::text from public.profiles where id = tests.uid('incomplete')),
  'client/incomplete_profile', 'editing auth user_metadata never changes authorization columns');

-- ===================================================== staff only elevate at aal2
-- (seed-agnostic: "every product" means whatever the table owner sees, not a hard-coded 1)
select tests.clear_authentication();
select tests.keep('n_products', to_jsonb((select count(*) from public.products)));
select tests.authenticate_as('factory', 'aal1');
select is((select count(*) from public.profiles where id in (select id from tests.ids)), 1::bigint,
  'factory manager at aal1 sees only their own profile');
select is((select count(*) from public.products), 0::bigint, 'factory manager at aal1 cannot read products');
select tests.authenticate_as('factory', 'aal2');
select is((select count(*) from public.profiles where id in (select id from tests.ids)), 10::bigint,
  'factory manager at aal2 sees every profile');
select is((select count(*) from public.products), (tests.kept('n_products') #>> '{}')::bigint,
  'factory manager at aal2 reads products');
select is((select count(*) from public.business_profiles), 0::bigint, 'factory manager never sees KYC data');
select is((select count(*) from public.audit_logs), 0::bigint, 'factory manager cannot read the audit log');
select tests.authenticate_as('finance', 'aal1');
select is((select count(*) from public.business_profiles), 0::bigint, 'finance officer at aal1 sees no KYC data');
select tests.authenticate_as('finance', 'aal2');
select is((select count(*) from public.business_profiles where profile_id in (select id from tests.ids)), 3::bigint,
  'finance officer at aal2 sees KYC data');
select tests.authenticate_as('gate', 'aal2');
select is((select count(*) from public.profiles where id in (select id from tests.ids)), 1::bigint,
  'gate officer sees only their own profile');
select is((select count(*) from public.products), 0::bigint, 'gate officer cannot read products');
select tests.authenticate_as('dispatcher', 'aal2');
select is((select count(*) from public.products), (tests.kept('n_products') #>> '{}')::bigint, 'dispatcher reads products');
select tests.authenticate_as('admin', 'aal1');
select is((select count(*) from public.audit_logs), 0::bigint, 'super admin at aal1 cannot read the audit log');
select tests.authenticate_as('admin', 'aal2');
select cmp_ok((select count(*) from public.audit_logs), '>', 0::bigint, 'super admin at aal2 reads the audit log');

-- ============================================================== suspended staff
select tests.clear_authentication();
update public.profiles set account_status = 'suspended' where id in (tests.uid('dispatcher'), tests.uid('admin2'));
select tests.authenticate_as('dispatcher', 'aal2');
select is(public.current_staff_role()::text, null::text, 'a suspended staff member has no staff role');
select is((select count(*) from public.profiles where id in (select id from tests.ids)), 1::bigint,
  'a suspended staff member sees only their own profile');
select is((select count(*) from public.products), 0::bigint, 'a suspended staff member cannot read products');
select tests.authenticate_as('admin2', 'aal2');
select throws_ok($$select public.generate_customer_code()$$, '42501', 'HM_FORBIDDEN',
  'a suspended super admin cannot call admin RPCs');

-- ================================================================ notifications
select tests.authenticate_as('retail');
select is((select count(*) from public.notifications), 1::bigint, 'a client sees only their own notifications');
select throws_ok(format($$insert into public.notifications (user_id, title, body) values (%L, 'x', 'y')$$, tests.uid('retail')),
  '42501', null, 'clients cannot create notifications');

-- ============================================================== private storage
select is((select count(*) from storage.objects where bucket_id = 'documents'), 1::bigint,
  'a client sees only their own uploaded documents');
select throws_ok(format($$insert into storage.objects (bucket_id, name) values ('documents', %L)$$,
    tests.uid('retail')::text || '/33333333-3333-4333-8333-333333333333.pdf'),
  '42501', null, 'clients cannot write to the documents bucket directly');
select tests.authenticate_as('finance', 'aal2');
select is((select count(*) from storage.objects where bucket_id = 'documents'), 2::bigint,
  'a finance officer at aal2 can read every document');
select tests.authenticate_as('finance', 'aal1');
select is((select count(*) from storage.objects where bucket_id = 'documents'), 0::bigint,
  'a finance officer at aal1 cannot read documents');

select * from finish();
rollback;
