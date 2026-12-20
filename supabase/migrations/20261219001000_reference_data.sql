-- =============================================================================
-- 20261219001000_reference_data.sql
-- Production-safe reference data: meat species and delivery zones for HUMURA Trading
-- Ltd (Kamonyi). Demo users/batches/products live in supabase/seed.sql instead.
-- Kinyarwanda and French names marked REVIEW-i18n need a native-speaker check.
-- =============================================================================

insert into public.meat_types
  (slug, name_en, name_rw, name_fr, handling_flag, segregation_group,
   default_storage_temp_min_c, default_storage_temp_max_c, default_shelf_life_hours,
   icon_key, cut_diagram_key, is_active, sort_order)
values
  ('beef',    'Beef',               'Inyama y''inka',     'Bœuf',              'halal_eligible', 'ruminant', 0, 4, 168, 'cow',     'beef_primals',  true,  10),
  ('goat',    'Goat (Chevon)',      'Inyama y''ihene',    'Chèvre (chevon)',   'halal_eligible', 'ruminant', 0, 4, 120, 'goat',    'goat_cuts',     true,  20),  -- REVIEW-i18n
  ('mutton',  'Sheep (Mutton)',     'Inyama y''intama',   'Mouton',            'halal_eligible', 'ruminant', 0, 4, 120, 'sheep',   'mutton_cuts',   true,  30),  -- REVIEW-i18n
  ('poultry', 'Poultry (Chicken)',  'Inyama y''inkoko',   'Volaille (poulet)', 'halal_eligible', 'poultry',  0, 2,  72, 'chicken', 'poultry_cuts',  true,  40),  -- REVIEW-i18n
  ('pork',    'Pork',               'Inyama y''ingurube', 'Porc',              'non_halal',      'pork',     0, 4, 120, 'pig',     'pork_cuts',     false, 50),  -- REVIEW-i18n
  ('rabbit',  'Rabbit',             'Inyama y''urukwavu', 'Lapin',             'halal_eligible', 'rabbit',   0, 2,  72, 'rabbit',  'rabbit_cuts',   false, 60)   -- REVIEW-i18n
on conflict (slug) do nothing;

insert into public.delivery_zones
  (slug, name_en, name_rw, name_fr, fee_rwf, free_above_rwf, min_order_kg, estimated_window, is_pickup, is_active)
values
  ('kamonyi',        'Kamonyi District',          'Akarere ka Kamonyi',          'District de Kamonyi',          2000,  150000,  5, 'Same day, 08:00-17:00',  false, true),
  ('kigali',         'Kigali City',               'Umujyi wa Kigali',            'Ville de Kigali',              5000,  300000, 10, 'Same day, 08:00-17:00',  false, true),
  ('southern',       'Southern Province',         'Intara y''Amajyepfo',         'Province du Sud',             12000,  600000, 25, 'Next day, 08:00-17:00',  false, true),
  ('factory_pickup', 'Factory pickup (Kamonyi)',  'Gufatira ku ruganda (Kamonyi)', 'Retrait à l''usine (Kamonyi)',    0,    null,  1, 'Mon-Sat, 07:00-17:00',  true,  true)  -- REVIEW-i18n
on conflict (slug) do nothing;
