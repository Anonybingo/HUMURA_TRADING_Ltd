-- Structural security invariants: grants, RLS coverage, definer hardening, immutability.
begin;
select plan(34);

select tests.fixture();

-- 0: the demo seed fails closed (migrations default the flag to production)
select is((select value from public.app_settings where key = 'environment'), '"production"'::jsonb,
  'app_settings.environment defaults to production so the demo seed refuses to run by default');

-- RLS gap guard: the only tables without any policy are the two internal ones, and no API role can read them
select is((select array_agg(c.relname::text order by c.relname) from pg_class c
             join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relkind = 'r'
              and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname)),
          array['counters', 'order_pin_secrets'],
          'only the internal counters and order_pin_secrets tables have no RLS policy');
select is_empty($$
  select c.relname, r.rolname from pg_class c join pg_namespace n on n.oid = c.relnamespace
   cross join (values ('anon'), ('authenticated'), ('service_role')) as r(rolname)
   where n.nspname = 'public' and c.relname in ('counters', 'order_pin_secrets')
     and (has_table_privilege(r.rolname, c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
          or has_any_column_privilege(r.rolname, c.oid, 'SELECT,INSERT,UPDATE')) $$,
  'no API role (service_role included) holds any privilege on the internal tables');

-- 1-5: RLS everywhere, nothing for anon, no DELETE/TRUNCATE for the API roles
select is_empty($$
  select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity $$,
  'every public table has RLS enabled');

select is_empty($$
  select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r'
     and (has_table_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
          or has_any_column_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,REFERENCES')) $$,
  'anon holds no table or column privilege on any public table');

select is_empty($$
  select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r'
     and has_table_privilege('authenticated', c.oid, 'DELETE,TRUNCATE') $$,
  'authenticated can never DELETE or TRUNCATE a public table');

select is_empty($$
  select c.relname, r.rolname from pg_class c join pg_namespace n on n.oid = c.relnamespace
   cross join (values ('anon'), ('authenticated'), ('service_role')) as r(rolname)
   where n.nspname = 'public' and c.relname in ('stock_movements', 'audit_logs', 'payment_events', 'gate_logs')
     and (has_table_privilege(r.rolname, c.oid, 'UPDATE') or has_table_privilege(r.rolname, c.oid, 'DELETE')
          or has_table_privilege(r.rolname, c.oid, 'TRUNCATE')) $$,
  'the four ledgers grant no UPDATE/DELETE/TRUNCATE to any API role (service_role included)');

select is_empty($$
  select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosecdef
     and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c = 'search_path=""') $$,
  'every SECURITY DEFINER function pins search_path to empty');

-- 6-9: function execution surface
select is((select array_agg(p.proname::text order by p.proname) from pg_proc p
             join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'EXECUTE')),
          array['get_public_catalog_preview'],
          'anon can execute exactly one function: the public catalog preview');

select is_empty($$
  select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and (p.proname like '\_%' or p.proname like 'tg\_%')
     and (has_function_privilege('anon', p.oid, 'EXECUTE')
          or has_function_privilege('authenticated', p.oid, 'EXECUTE')
          or has_function_privilege('service_role', p.oid, 'EXECUTE')) $$,
  'internal (_*) and trigger (tg_*) functions are executable by no API role');

select ok(not has_function_privilege('authenticated',
  'public.confirm_order_payment(uuid,text,text,text,bigint,jsonb)', 'EXECUTE'),
  'payment confirmation is not callable by signed-in users');
select ok(not has_function_privilege('authenticated', 'public.release_expired_reservations(integer)', 'EXECUTE'),
  'reservation expiry is not callable by signed-in users');

-- 10-11: MFA policies
select is((select count(*)::int from pg_policies
            where schemaname = 'public' and permissive = 'RESTRICTIVE' and policyname like '%requires_aal2'),
          18, 'all 18 staff-visible tables carry a RESTRICTIVE aal2 policy');
select is((select count(*)::int from pg_policies
            where schemaname = 'storage' and tablename = 'objects' and permissive = 'RESTRICTIVE'),
          1, 'storage.objects carries the RESTRICTIVE aal2 policy');

-- 12-15: TIN rules
select throws_ok(format($$insert into public.business_profiles (profile_id, entity_type, tin_number)
  values (%L, 'company_ltd', '000000000')$$, tests.uid('incomplete')), '23514', null, 'TIN 000000000 is rejected');
select throws_ok(format($$insert into public.business_profiles (profile_id, entity_type, tin_number)
  values (%L, 'company_ltd', '999999999')$$, tests.uid('incomplete')), '23514', null, 'TIN 999999999 is rejected');
select throws_ok(format($$insert into public.business_profiles (profile_id, entity_type, tin_number)
  values (%L, 'company_ltd', '12345ABCD')$$, tests.uid('incomplete')), '23514', null, 'non-numeric TIN is rejected');
select lives_ok(format($$insert into public.business_profiles (profile_id, entity_type, tin_number)
  values (%L, 'company_ltd', '123456789')$$, tests.uid('incomplete')), 'a valid 9-digit TIN is accepted');

-- 16: composite integrity (a product's species must equal its batch's species)
insert into public.meat_types (slug, name_en, name_rw, name_fr, segregation_group, default_shelf_life_hours)
  values ('test_x', 'Test X', 'Test X', 'Test X', 'test_group', 24);
insert into public.slaughter_batches (batch_code, meat_type_id, handling_status, intake_date, slaughter_at,
    expires_at, animal_count, inspection_ref, created_by)
  values ('B-TEST-0001', (select id from public.meat_types where slug = 'beef'), 'halal_certified', current_date,
          now(), now() + interval '5 days', 3, 'INSP-1', tests.uid('factory'));
select throws_ok(format($$insert into public.products (meat_type_id, batch_id, slug, sku, category, name_en, name_rw, name_fr,
    retail_price_rwf, wholesale_price_rwf, hospitality_price_rwf)
  values (%L, %L, 'bad-mix', 'BAD-MIX-1', 'primal_cut', 'Bad', 'Bad', 'Bad', 1000, 900, 950)$$,
    (select id from public.meat_types where slug = 'test_x'),
    (select id from public.slaughter_batches where batch_code = 'B-TEST-0001')),
  '23503', null, 'a product cannot point at a batch of another species');

-- 17: customer code alphabet (no 0, O, 1, I, L)
select throws_ok(format($$update public.profiles set customer_code = 'HMR-AAA0-11' where id = %L$$, tests.uid('retail')),
  '23514', null, 'customer codes containing ambiguous characters are rejected');

-- 18-25: generators and helpers
select tests.authenticate_as('admin', 'aal2');
select ok((select bool_and(c ~ '^HMR-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{2}$')
             from (select public.generate_customer_code() as c from generate_series(1, 200)) s),
  '200 generated customer codes all use the 31-character alphabet and format');
select tests.clear_authentication();
select ok((select bool_and(p ~ '^[0-9]{6}$') from (select public._random_pin() as p from generate_series(1, 300)) s),
  '300 generated PINs are all exactly 6 digits');
select ok(public._constant_time_eq('abc123', 'abc123'), 'constant-time compare: equal strings match');
select ok(not public._constant_time_eq('abc123', 'abc124'), 'constant-time compare: different strings differ');
select ok(not public._constant_time_eq('abc', null), 'constant-time compare: NULL never matches');
select is(public._normalize_auth_phone('250788123456'), '+250788123456', 'GoTrue phone (no plus) is normalised to E.164');
select is(public._normalize_auth_phone('+250788123456'), '+250788123456', 'E.164 phone is kept');
select is(public._normalize_auth_phone('0788123456'), null, 'a local-format number is not accepted as E.164');

-- performance guard (mirrors Supabase lint 0001): every foreign key has an index that starts with its columns, in order
select is((select coalesce(array_agg(c.conrelid::regclass::text || '.' || c.conname::text
                                     order by c.conrelid::regclass::text, c.conname::text), '{}'::text[])
             from pg_constraint c
            where c.contype = 'f' and c.connamespace = 'public'::regnamespace
              and not exists (select 1 from pg_index i
                               where i.indrelid = c.conrelid and i.indisvalid
                                 and (string_to_array(i.indkey::text, ' ')::int2[])[1:cardinality(c.conkey)] = c.conkey)),
          '{}'::text[],
          'every public foreign key has a covering index (leading columns in constraint order)');

-- 26-30: immutability even for the owner role
select throws_ok($$update public.audit_logs set action = 'tampered'$$, '42501', null, 'audit_logs rows cannot be updated');
select throws_ok($$delete from public.audit_logs$$, '42501', null, 'audit_logs rows cannot be deleted');
select throws_ok($$truncate public.gate_logs$$, '42501', null, 'gate_logs cannot be truncated');
select throws_ok($$truncate public.payment_events$$, '42501', null, 'payment_events cannot be truncated');
select throws_ok($$truncate public.stock_movements$$, '42501', null, 'stock_movements cannot be truncated');

select * from finish();
rollback;
