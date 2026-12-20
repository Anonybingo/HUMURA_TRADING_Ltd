-- Test helpers (schema `tests`). Committed on purpose so the following test files can use them.
-- Never shipped to production: supabase/tests is not part of the migrations.
begin;
select plan(1);

create schema if not exists tests;
create table if not exists tests.ids (label text primary key, id uuid not null);

create or replace function tests.create_user(p_label text, p_phone text default null, p_meta jsonb default null)
returns uuid language plpgsql as $$
declare v_id uuid := gen_random_uuid();
begin
  insert into auth.users (id, aud, role, email, phone, email_confirmed_at, raw_app_meta_data,
                          raw_user_meta_data, created_at, updated_at)
  values (v_id, 'authenticated', 'authenticated', p_label || '@humura.test', p_phone, now(), '{}'::jsonb,
          coalesce(p_meta, jsonb_build_object('full_name', initcap(p_label))), now(), now());
  return v_id;
end $$;

create or replace function tests.uid(p_label text) returns uuid language sql stable as $$
  select id from tests.ids where label = p_label
$$;

create or replace function tests.clear_authentication() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claim.role', '', true);
end $$;

create or replace function tests.authenticate_as(p_label text, p_aal text default 'aal1') returns void
language plpgsql as $$
declare v_id uuid;
begin
  perform tests.clear_authentication();
  select id into v_id from tests.ids where label = p_label;
  if v_id is null then raise exception 'unknown test user %', p_label; end if;
  perform set_config('request.jwt.claims',
    json_build_object('sub', v_id, 'role', 'authenticated', 'aal', p_aal)::text, true);
  perform set_config('request.jwt.claim.sub', v_id::text, true);
  perform set_config('request.jwt.claim.role', 'authenticated', true);
  execute 'set local role authenticated';
end $$;

create or replace function tests.authenticate_as_anon() returns void language plpgsql as $$
begin
  perform tests.clear_authentication();
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('request.jwt.claim.role', 'anon', true);
  execute 'set local role anon';
end $$;

create or replace function tests.authenticate_as_service() returns void language plpgsql as $$
begin
  perform tests.clear_authentication();
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  perform set_config('request.jwt.claim.role', 'service_role', true);
  execute 'set local role service_role';
end $$;

-- Ten users covering every role in the spec:
--   incomplete, pending, retail, wholesale  (clients)
--   gate, factory, finance, dispatcher, admin, admin2  (staff)
create or replace function tests.fixture() returns void language plpgsql as $$
declare
  l text;
  v_id uuid;
begin
  foreach l in array array['incomplete','pending','retail','wholesale','gate','factory','finance','dispatcher','admin','admin2']
  loop
    v_id := tests.create_user(l);
    insert into tests.ids values (l, v_id);
  end loop;

  update public.profiles set role = 'gate_officer',    account_status = 'approved' where id = tests.uid('gate');
  update public.profiles set role = 'factory_manager', account_status = 'approved' where id = tests.uid('factory');
  update public.profiles set role = 'finance_officer', account_status = 'approved' where id = tests.uid('finance');
  update public.profiles set role = 'dispatcher',      account_status = 'approved' where id = tests.uid('dispatcher');
  update public.profiles set role = 'super_admin',     account_status = 'approved' where id in (tests.uid('admin'), tests.uid('admin2'));

  update public.profiles
     set account_status = 'pending_approval', requested_buyer_tier = 'wholesale', onboarding_completed_at = now(),
         consent_privacy_at = now(), consent_privacy_version = '2026-12-v1'
   where id = tests.uid('pending');

  update public.profiles
     set account_status = 'approved', buyer_tier = 'retail', requested_buyer_tier = 'retail',
         customer_code = 'HMR-RT7K-34', qr_key_id = 'k1', qr_signature = repeat('A', 86),
         approved_at = now(), approved_by = tests.uid('admin'), onboarding_completed_at = now(),
         consent_privacy_at = now(), consent_privacy_version = '2026-12-v1'
   where id = tests.uid('retail');

  update public.profiles
     set account_status = 'approved', buyer_tier = 'wholesale', requested_buyer_tier = 'wholesale',
         customer_code = 'HMR-WH5P-67', qr_key_id = 'k1', qr_signature = repeat('B', 86),
         approved_at = now(), approved_by = tests.uid('admin'), onboarding_completed_at = now(),
         consent_privacy_at = now(), consent_privacy_version = '2026-12-v1'
   where id = tests.uid('wholesale');

  insert into public.business_profiles (profile_id, entity_type, legal_name, trading_name, tin_number) values
    (tests.uid('pending'),   'company_ltd',     'Pending Co Ltd', 'Pending Co',   '123456789'),
    (tests.uid('retail'),    'individual_shop', null,             'Retail Shop',  null),
    (tests.uid('wholesale'), 'company_ltd',     'Wholesale Ltd',  'Wholesale Co', '987654321');
end $$;

-- The PG exception DETAIL ('field:<name>') a statement raises, or NULL when it ran fine.
create or replace function tests.err_detail(p_sql text) returns text language plpgsql as $$
declare d text;
begin
  execute p_sql;
  return null;
exception when others then
  get stacked diagnostics d = pg_exception_detail;
  return coalesce(d, '');
end $$;

-- The SQLSTATE a statement raises, or NULL when it ran fine.
create or replace function tests.err_state(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return null;
exception when others then
  return sqlstate;
end $$;

-- Authenticate as a fixture user but with extra (possibly forged) JWT claims.
create or replace function tests.authenticate_with_claims(p_label text, p_claims jsonb) returns void
language plpgsql as $$
begin
  perform tests.authenticate_as(p_label, coalesce(p_claims ->> 'aal', 'aal1'));
  perform set_config('request.jwt.claims',
    (jsonb_build_object('sub', tests.uid(p_label), 'role', 'authenticated') || p_claims)::text, true);
end $$;

-- Onboarding payload builders (documents must exist in storage.objects for the given user).
create or replace function tests.retail_business() returns jsonb language sql stable as $$
  select jsonb_build_object('trading_name', 'Mama Alice Butchery', 'district', 'Kamonyi', 'sector', 'Runda',
    'cell', 'Kabugo', 'cold_storage_type', 'chiller_fridge', 'estimated_weekly_kg', 40)
$$;

create or replace function tests.wholesale_business(p_uid uuid) returns jsonb language sql stable as $$
  select jsonb_build_object('entity_type', 'company_ltd', 'legal_name', 'Kamonyi Traders Ltd',
    'trading_name', 'Kamonyi Traders', 'tin_number', '111222333',
    'rdb_or_rca_cert_path', p_uid::text || '/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.pdf',
    'authorized_rep_name', 'Jean Uwimana', 'authorized_rep_title', 'Managing Director',
    'district', 'Kamonyi', 'sector', 'Runda', 'cell', 'Kabugo', 'secondary_phone', '+250788654321',
    'billing_email', 'billing@kamonyi-traders.test', 'transport_type', 'insulated_van',
    'cold_storage_type', 'cold_room', 'estimated_weekly_kg', 500)
$$;

create or replace function tests.onboarding_payload(p_tier text, p_business jsonb, p_extra jsonb default '{}'::jsonb)
returns jsonb language sql stable as $$
  select jsonb_build_object('buyer_tier', p_tier, 'full_name', 'Alice Mukamana', 'preferred_locale', 'rw',
    'phone', '+250788123456', 'consent', jsonb_build_object('accepted', true, 'version', '2026-12-v1'),
    'business', p_business) || p_extra
$$;

-- Keep a jsonb value for later statements (transaction-local), e.g. a checkout result.
create or replace function tests.keep(p_key text, p_val jsonb) returns void language sql as $$
  select set_config('tests.' || p_key, p_val::text, true)
$$;
create or replace function tests.kept(p_key text) returns jsonb language sql stable as $$
  select current_setting('tests.' || p_key)::jsonb
$$;

-- A one-line cart for reserve_order_stock, by product label (see tests.catalog_fixture).
create or replace function tests.cart(p_label text, p_kg numeric) returns jsonb language sql stable as $$
  select jsonb_build_array(jsonb_build_object('product_id', tests.uid(p_label), 'weight_kg', p_kg))
$$;

create or replace function tests.checkout(p_zone text, p_slot text, p_method text, p_items jsonb,
                                          p_req uuid default null)
returns jsonb language sql volatile as $$
  select public.reserve_order_stock((select id from public.delivery_zones where slug = p_zone),
    (select id from tests.ids where label = p_slot), 'KG 12 Ave, Runda', p_method, p_items, p_req)
$$;

-- Two beef batches (halal-certified + non-halal), three products and three delivery slots.
--   p_top  Topside  retail 8000 / wholesale 7000  (500 kg, halal batch)
--   p_brk  Brisket  retail 6000 / wholesale 5000  (200 kg, non-halal batch)
--   p_hid  Hidden   unpublished, no stock
--   s_a (kamonyi, max 2 orders)  s_w (kamonyi, max 15 kg)  s_kgl (kigali)
create or replace function tests.catalog_fixture() returns void language plpgsql as $$
declare
  v_beef  uuid := (select id from public.meat_types where slug = 'beef');
  v_halal uuid;
  v_std   uuid;
  v_kam   uuid := (select id from public.delivery_zones where slug = 'kamonyi');
  v_kgl   uuid := (select id from public.delivery_zones where slug = 'kigali');
begin
  insert into public.slaughter_batches (batch_code, meat_type_id, handling_status, intake_date, slaughter_at,
      expires_at, animal_count, inspection_ref, created_by)
  values ('B-ORD-HALAL', v_beef, 'halal_certified', current_date, now(), now() + interval '5 days', 4,
          'INSP-ORD-1', tests.uid('factory'))
  returning id into v_halal;
  insert into public.slaughter_batches (batch_code, meat_type_id, handling_status, intake_date, slaughter_at,
      expires_at, animal_count, inspection_ref, created_by)
  values ('B-ORD-STD', v_beef, 'non_halal', current_date, now(), now() + interval '5 days', 2,
          'INSP-ORD-2', tests.uid('factory'))
  returning id into v_std;

  insert into public.products (meat_type_id, batch_id, slug, sku, category, name_en, name_rw, name_fr,
      cut_zone_key, retail_price_rwf, wholesale_price_rwf, hospitality_price_rwf, is_published) values
    (v_beef, v_halal, 'ord-beef-topside', 'ORD-BEEF-TOP', 'primal_cut', 'Topside', 'Topside', 'Topside', 'topside', 8000, 7000, 7500, true),
    (v_beef, v_std,   'ord-beef-brisket', 'ORD-BEEF-BRK', 'primal_cut', 'Brisket', 'Brisket', 'Brisket', 'brisket', 6000, 5000, 5500, true),
    (v_beef, v_halal, 'ord-beef-hidden',  'ORD-BEEF-HID', 'primal_cut', 'Hidden',  'Hidden',  'Hidden',  'hidden',  9000, 8000, 8500, false);
  insert into tests.ids select 'p_top', id from public.products where sku = 'ORD-BEEF-TOP';
  insert into tests.ids select 'p_brk', id from public.products where sku = 'ORD-BEEF-BRK';
  insert into tests.ids select 'p_hid', id from public.products where sku = 'ORD-BEEF-HID';
  perform public._apply_stock_movement(tests.uid('p_top'), 'batch_intake', 500, 0, null, 'fixture intake', null);
  perform public._apply_stock_movement(tests.uid('p_brk'), 'batch_intake', 200, 0, null, 'fixture intake', null);

  insert into public.delivery_slots (zone_id, slot_date, window_label, max_orders, max_weight_kg) values
    (v_kam, current_date + 1, 'SLOT-A',   2,  1000),
    (v_kam, current_date + 2, 'SLOT-W',   10, 15),
    (v_kgl, current_date + 1, 'SLOT-KGL', 5,  500);
  insert into tests.ids select 's_a',   id from public.delivery_slots where window_label = 'SLOT-A';
  insert into tests.ids select 's_w',   id from public.delivery_slots where window_label = 'SLOT-W';
  insert into tests.ids select 's_kgl', id from public.delivery_slots where window_label = 'SLOT-KGL';
end $$;

grant usage on schema tests to anon, authenticated, service_role;
grant select on tests.ids to anon, authenticated, service_role;
grant execute on all functions in schema tests to anon, authenticated, service_role;

select pass('test helpers installed');
select * from finish();
commit;   -- keep the helpers for the other test files
