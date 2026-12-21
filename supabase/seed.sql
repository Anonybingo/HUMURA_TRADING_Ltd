-- =============================================================================
-- supabase/seed.sql  -  DEMO DATA ONLY (HUMURA Trading Ltd, Kamonyi)
--
-- NEVER part of a migration and NEVER for a production database:
--   * the first thing it does is refuse to run unless app_settings.environment = "development".
--     The migrations default that flag to "production", so a forgotten flag fails CLOSED;
--   * only scripts/db/seed-local.sh flips the flag, and only on a loopback (local) database.
--
-- Idempotent: running it again skips what exists (users, batches, products, slots) and takes
-- opening stock through the ledger only for products created by that run.
--
-- Demo accounts (password for all: Demo-Passw0rd-2026 - local development only):
--   staff    admin.demo@humura.test   factory.demo@humura.test   finance.demo@humura.test
--            dispatch.demo@humura.test   gate.demo@humura.test
--   clients  retail.demo@humura.test (HMR-DM3R-24)   wholesale.demo@humura.test (HMR-DM6W-58)
--            hotel.demo@humura.test (HMR-DM9H-72)    pending.demo@humura.test (awaiting approval)
-- Staff must still enrol TOTP on first sign-in (aal2). The client QR signatures below are
-- PLACEHOLDERS: re-sign them with the dev key (Phase 3) before testing the QR scanner; the typed
-- customer code works as is. Business names/addresses are fictional.
-- Kinyarwanda / French names are marked REVIEW-i18n until a native speaker has checked them.
-- =============================================================================
do $seed$
declare
  v_env      text;
  v_pwd      text;
  v_admin    uuid := '00000000-0000-4000-8000-000000000a01';
  v_factory  uuid := '00000000-0000-4000-8000-000000000a02';
  v_kamonyi  uuid;
  r          record;
  v_product  uuid;
begin
  -- 0. guard (fails closed) --------------------------------------------------
  select value #>> '{}' into v_env from public.app_settings where key = 'environment';
  if coalesce(v_env, 'production') <> 'development' then
    raise exception 'seed.sql refused: app_settings.environment is "%" (must be "development"). Demo data never goes into production; for a local database use scripts/db/seed-local.sh.',
      coalesce(v_env, 'unset') using errcode = '55000';
  end if;

  select id into v_kamonyi from public.delivery_zones where slug = 'kamonyi';
  if v_kamonyi is null then
    raise exception 'seed.sql needs the reference data from migration 20261219001000 (delivery zones, meat types)' using errcode = '55000';
  end if;
  v_pwd := extensions.crypt('Demo-Passw0rd-2026', extensions.gen_salt('bf', 10));

  -- 1. auth users (the on_auth_user_created trigger creates the matching profiles) ----------
  for r in select * from (values
      ('00000000-0000-4000-8000-000000000a01'::uuid, 'admin.demo@humura.test',     'Demo Super Admin'),
      ('00000000-0000-4000-8000-000000000a02',       'factory.demo@humura.test',   'Demo Factory Manager'),
      ('00000000-0000-4000-8000-000000000a03',       'finance.demo@humura.test',   'Demo Finance Officer'),
      ('00000000-0000-4000-8000-000000000a04',       'dispatch.demo@humura.test',  'Demo Dispatcher'),
      ('00000000-0000-4000-8000-000000000a05',       'gate.demo@humura.test',      'Demo Gate Officer'),
      ('00000000-0000-4000-8000-000000000b01',       'retail.demo@humura.test',    'Mukamana Claudine'),
      ('00000000-0000-4000-8000-000000000b02',       'wholesale.demo@humura.test', 'Habimana Jean Paul'),
      ('00000000-0000-4000-8000-000000000b03',       'hotel.demo@humura.test',     'Uwase Diane'),
      ('00000000-0000-4000-8000-000000000b04',       'pending.demo@humura.test',   'Nsengimana Eric')
    ) as t(id, email, full_name)
  loop
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
                            raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
                            confirmation_token, recovery_token, email_change_token_new, email_change)
    values ('00000000-0000-0000-0000-000000000000', r.id, 'authenticated', 'authenticated', r.email, v_pwd, now(),
            '{"provider": "email", "providers": ["email"]}'::jsonb, jsonb_build_object('full_name', r.full_name),
            now(), now(), '', '', '', '')
    on conflict (id) do nothing;
    insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (r.id::text, r.id, jsonb_build_object('sub', r.id::text, 'email', r.email, 'email_verified', true),
            'email', now(), now(), now())
    on conflict (provider_id, provider) do nothing;
  end loop;

  -- 2. roles, approval state and business profiles (authorization lives ONLY in public.profiles) ----
  update public.profiles p
     set role = 'super_admin', account_status = 'approved', full_name = 'Demo Super Admin'
   where p.id = v_admin;
  update public.profiles set role = 'factory_manager', account_status = 'approved' where id = '00000000-0000-4000-8000-000000000a02';
  update public.profiles set role = 'finance_officer', account_status = 'approved' where id = '00000000-0000-4000-8000-000000000a03';
  update public.profiles set role = 'dispatcher',      account_status = 'approved' where id = '00000000-0000-4000-8000-000000000a04';
  update public.profiles set role = 'gate_officer',    account_status = 'approved' where id = '00000000-0000-4000-8000-000000000a05';

  for r in select * from (values
      ('00000000-0000-4000-8000-000000000b01'::uuid, 'approved', 'retail',      'HMR-DM3R-24', 'individual_shop',
        null::text, 'Mukamana Butchery', null::text,  'Runda',        'Demo address, main road',
        'Mon-Sat 06:00-19:00', 'chiller_fridge', 'pickup_self',           45),
      ('00000000-0000-4000-8000-000000000b02',       'approved', 'wholesale',   'HMR-DM6W-58', 'company_ltd',
        'Kamonyi Fresh Mart Ltd', 'Fresh Mart',     '102345678', 'Gacurabwenge', 'Demo address, market road',
        'Mon-Sat 05:00-18:00', 'cold_room',      'own_refrigerated_truck', 600),
      ('00000000-0000-4000-8000-000000000b03',       'approved', 'hospitality', 'HMR-DM9H-72', 'company_ltd',
        'Lake View Hotel Ltd',    'Lake View Hotel', '103456789', 'Musambira',    'Demo address, lakeside',
        'Daily 05:00-22:00',   'cold_room',      'insulated_van',          250),
      ('00000000-0000-4000-8000-000000000b04',       'pending_approval', null,   null,          'company_ltd',
        'Runda Cold Chain Traders Ltd', 'Runda Cold Chain', '104567890', 'Runda', 'Demo address, industrial zone',
        'Mon-Fri 06:00-17:00', 'deep_freezer',   'insulated_van',          300)
    ) as t(id, status, tier, code, entity, legal_name, trading_name, tin, sector, landmark, hours, cold, transport, weekly_kg)
  loop
    update public.profiles
       set account_status          = r.status::public.account_status,
           buyer_tier              = r.tier::public.buyer_tier,
           requested_buyer_tier    = coalesce(r.tier, 'wholesale')::public.buyer_tier,
           customer_code           = r.code,
           qr_key_id               = case when r.code is not null then 'dev1' end,
           qr_signature            = case when r.code is not null then repeat('D', 86) end,
           approved_by             = case when r.status = 'approved' then v_admin end,
           approved_at             = case when r.status = 'approved' then now() end,
           onboarding_completed_at = now(),
           consent_privacy_at      = now(),
           consent_privacy_version = '2026-12-v1'
     where id = r.id;
    insert into public.business_profiles
      (profile_id, entity_type, legal_name, trading_name, tin_number, district, sector, address_landmark,
       operating_hours, cold_storage_type, transport_type, preferred_zone_id, estimated_weekly_kg, handling_pref)
    values (r.id, r.entity::public.entity_type, r.legal_name, r.trading_name, r.tin, 'Kamonyi', r.sector, r.landmark,
            r.hours, r.cold::public.cold_storage_type, r.transport::public.transport_type, v_kamonyi, r.weekly_kg,
            'halal_certified')
    on conflict (profile_id) do nothing;
  end loop;

  -- 3. one batch per species (STRICTLY one species per batch) --------------------------------
  insert into public.slaughter_batches
    (batch_code, meat_type_id, handling_status, intake_date, slaughter_at, expires_at, animal_count,
     total_dressed_weight_kg, cold_room_zone, cold_room_temp_c, inspection_ref, notes, created_by)
  select t.code, m.id, 'halal_certified', current_date, now() - interval '20 hours',
         now() - interval '20 hours' + make_interval(hours => m.default_shelf_life_hours),
         t.animals, t.kg, t.room, t.temp, t.insp, 'Demo batch', v_factory
    from (values ('BF-DEMO-A1', 'beef',    6, 1450, 'CR-1', 2.0, 'INSP-DEMO-0001'),
                 ('GT-DEMO-A1', 'goat',   14,  210, 'CR-2', 2.5, 'INSP-DEMO-0002'),
                 ('MT-DEMO-A1', 'mutton',  9,  190, 'CR-2', 2.5, 'INSP-DEMO-0003'),
                 ('PL-DEMO-A1', 'poultry', 220, 330, 'CR-3', 1.0, 'INSP-DEMO-0004')
         ) as t(code, species, animals, kg, room, temp, insp)
    join public.meat_types m on m.slug = t.species
  on conflict (batch_code) do nothing;

  -- 4. cuts/products; opening stock enters ONLY through the stock ledger ----------------------
  for r in select * from (values
      ('BF-DEMO-A1', 'DEMO-BEEF-FILLET',  'demo-beef-fillet',   'primal_cut', 'Beef fillet',          'Fillet y''inka',            'Filet de bœuf',          'fillet',  12000, 10500, 11000,  60),
      ('BF-DEMO-A1', 'DEMO-BEEF-RUMP',    'demo-beef-rump',     'primal_cut', 'Beef rump steak',      'Rump steak y''inka',        'Rumsteck de bœuf',       'rump',     9000,  8000,  8500,  90),
      ('BF-DEMO-A1', 'DEMO-BEEF-TOPSIDE', 'demo-beef-topside',  'primal_cut', 'Beef topside',         'Topside y''inka',           'Tende de tranche',       'topside',  8000,  7000,  7500, 120),
      ('BF-DEMO-A1', 'DEMO-BEEF-BRISKET', 'demo-beef-brisket',  'primal_cut', 'Beef brisket',         'Brisket y''inka',           'Poitrine de bœuf',       'brisket',  6500,  5500,  6000, 100),
      ('BF-DEMO-A1', 'DEMO-BEEF-MINCE',   'demo-beef-mince',    'processed',  'Minced beef',          'Inyama y''inka isekuye',    'Bœuf haché',             'mince',    7000,  6200,  6600,  80),
      ('BF-DEMO-A1', 'DEMO-BEEF-BONES',   'demo-beef-bones',    'bones',      'Beef bones (soup)',    'Amagufa y''inka',           'Os de bœuf (soupe)',     'bones',    2000,  1500,  1700, 150),
      ('BF-DEMO-A1', 'DEMO-BEEF-LIVER',   'demo-beef-liver',    'offal',      'Beef liver',           'Umwijima w''inka',          'Foie de bœuf',           'liver',    4500,  3800,  4000,  40),
      ('GT-DEMO-A1', 'DEMO-GOAT-LEG',     'demo-goat-leg',      'primal_cut', 'Goat leg',             'Ukuguru k''ihene',          'Gigot de chèvre',        'leg',      8500,  7500,  8000,  70),
      ('GT-DEMO-A1', 'DEMO-GOAT-RIBS',    'demo-goat-ribs',     'primal_cut', 'Goat ribs',            'Imbavu z''ihene',           'Côtes de chèvre',        'ribs',     7500,  6700,  7000,  50),
      ('GT-DEMO-A1', 'DEMO-GOAT-CARCASS', 'demo-goat-carcass',  'carcass',    'Goat (dressed carcass)', 'Ihene yose (yatunganyijwe)', 'Chèvre entière (habillée)', 'carcass', 7000,  6300,  6600, 200),
      ('MT-DEMO-A1', 'DEMO-MUTTON-LEG',   'demo-mutton-leg',    'primal_cut', 'Mutton leg',           'Ukuguru k''intama',         'Gigot de mouton',        'leg',      9500,  8500,  9000,  60),
      ('MT-DEMO-A1', 'DEMO-MUTTON-CHOPS', 'demo-mutton-chops',  'primal_cut', 'Mutton chops',         'Imbavu z''intama',          'Côtelettes de mouton',   'chops',   10000,  9000,  9500,  45),
      ('PL-DEMO-A1', 'DEMO-CHICKEN-WHOLE','demo-chicken-whole', 'carcass',    'Whole chicken (dressed)', 'Inkoko yose (yatunganyijwe)', 'Poulet entier (vidé)', 'whole',    5500,  4800,  5000, 150),
      ('PL-DEMO-A1', 'DEMO-CHICKEN-BREAST','demo-chicken-breast','primal_cut','Chicken breast',       'Igituza cy''inkoko',        'Blanc de poulet',        'breast',   8000,  7200,  7500,  60),
      ('PL-DEMO-A1', 'DEMO-CHICKEN-THIGH','demo-chicken-thigh', 'primal_cut', 'Chicken thighs',       'Ibibero by''inkoko',        'Cuisses de poulet',      'thigh',    6000,  5400,  5700,  70),
      ('PL-DEMO-A1', 'DEMO-CHICKEN-WINGS','demo-chicken-wings', 'primal_cut', 'Chicken wings',        'Amababa y''inkoko',         'Ailes de poulet',        'wings',    5000,  4500,  4700,  50)
    ) as t(batch_code, sku, slug, category, name_en, name_rw, name_fr, cut_zone_key, retail, wholesale, hospitality, intake_kg)   -- REVIEW-i18n (all rw/fr names)
  loop
    v_product := null;
    insert into public.products
      (meat_type_id, batch_id, slug, sku, category, name_en, name_rw, name_fr, cut_zone_key,
       retail_price_rwf, wholesale_price_rwf, hospitality_price_rwf, storage_temp_c, is_published)
    select b.meat_type_id, b.id, r.slug, r.sku, r.category::public.product_category, r.name_en, r.name_rw, r.name_fr,
           r.cut_zone_key, r.retail, r.wholesale, r.hospitality, 2.0, true
      from public.slaughter_batches b
     where b.batch_code = r.batch_code
    on conflict (sku) do nothing
    returning id into v_product;
    if v_product is not null then
      perform public._apply_stock_movement(v_product, 'batch_intake', r.intake_kg, 0, null, 'Demo opening stock');
    end if;
  end loop;

  -- 5. delivery slots for the next six days (labels are unique per zone and date) -------------
  insert into public.delivery_slots (zone_id, slot_date, window_label, max_orders, max_weight_kg)
  select z.id, current_date + d, w.label, w.max_orders, w.max_kg
    from (values ('kamonyi',  'Morning 08:00-12:00',   12, 600),
                 ('kamonyi',  'Afternoon 13:00-17:00', 12, 600),
                 ('kigali',   'Morning 08:00-12:00',   10, 800),
                 ('kigali',   'Afternoon 13:00-17:00', 10, 800),
                 ('southern', 'Full day 08:00-17:00',   6, 500)
         ) as w(zone, label, max_orders, max_kg)
    join public.delivery_zones z on z.slug = w.zone
   cross join generate_series(1, 6) as d
  on conflict (zone_id, slot_date, window_label) do nothing;

  -- 6. post-condition: the ledger and the stock columns agree --------------------------------
  if exists (select 1 from public.products p
              where p.available_kg <> coalesce((select sum(m.delta_available_kg) from public.stock_movements m where m.product_id = p.id), 0)
                 or p.reserved_kg  <> coalesce((select sum(m.delta_reserved_kg)  from public.stock_movements m where m.product_id = p.id), 0)) then
    raise exception 'seed.sql left stock drift between products and the ledger' using errcode = 'XX000';
  end if;
  raise notice 'HUMURA demo seed loaded (9 demo accounts, 4 batches, 16 products, delivery slots for 6 days).';
end
$seed$;
