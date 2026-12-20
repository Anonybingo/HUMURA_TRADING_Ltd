-- =============================================================================
-- 20261219000300_catalog.sql
-- meat_types, delivery_zones, delivery_slots, slaughter_batches, products.
-- Stock columns on products can only ever change through the stock_movements
-- ledger (see 20261219000500_ledgers.sql); direct writes are blocked twice
-- (column privileges + guard trigger).
-- =============================================================================

-- ------------------------------------------------------------------ meat_types
create table public.meat_types (
  id                         uuid primary key default gen_random_uuid(),
  slug                       text not null unique check (slug ~ '^[a-z][a-z0-9_]{1,31}$'),
  name_en                    text not null check (char_length(name_en) between 2 and 80),
  name_rw                    text not null check (char_length(name_rw) between 2 and 80),
  name_fr                    text not null check (char_length(name_fr) between 2 and 80),
  handling_flag              public.meat_handling_flag not null default 'standard',
  segregation_group          text not null check (segregation_group ~ '^[a-z][a-z0-9_]{1,31}$'),
  default_storage_temp_min_c numeric(4, 1) not null default 0,
  default_storage_temp_max_c numeric(4, 1) not null default 4,
  default_shelf_life_hours   integer not null check (default_shelf_life_hours between 1 and 8760),
  icon_key                   text check (icon_key is null or icon_key ~ '^[a-z][a-z0-9_-]{1,31}$'),
  cut_diagram_key            text check (cut_diagram_key is null or cut_diagram_key ~ '^[a-z][a-z0-9_-]{1,31}$'),
  is_active                  boolean not null default true,
  sort_order                 integer not null default 100,
  created_at                 timestamptz not null default now(),
  updated_at                 timestamptz not null default now(),
  constraint meat_types_temp_range check (default_storage_temp_min_c <= default_storage_temp_max_c)
);
create trigger meat_types_10_updated_at before update on public.meat_types
  for each row execute function public.tg_set_updated_at();

-- ------------------------------------------------------------- delivery_zones
create table public.delivery_zones (
  id               uuid primary key default gen_random_uuid(),
  slug             text not null unique check (slug ~ '^[a-z][a-z0-9_]{1,31}$'),
  name_en          text not null check (char_length(name_en) between 2 and 80),
  name_rw          text not null check (char_length(name_rw) between 2 and 80),
  name_fr          text not null check (char_length(name_fr) between 2 and 80),
  fee_rwf          bigint not null default 0 check (fee_rwf >= 0),
  free_above_rwf   bigint check (free_above_rwf is null or free_above_rwf > 0),
  min_order_kg     numeric(8, 3) not null default 0 check (min_order_kg >= 0),
  estimated_window text check (estimated_window is null or char_length(estimated_window) <= 80),
  is_pickup        boolean not null default false,
  is_active        boolean not null default true,
  created_at       timestamptz not null default now(),
  constraint delivery_zones_pickup_is_free check (not is_pickup or fee_rwf = 0)
);

alter table public.business_profiles
  add constraint business_profiles_preferred_zone_fk
  foreign key (preferred_zone_id) references public.delivery_zones (id);
create index business_profiles_zone_idx on public.business_profiles (preferred_zone_id)
  where preferred_zone_id is not null;

-- ------------------------------------------------------------- delivery_slots
create table public.delivery_slots (
  id               uuid primary key default gen_random_uuid(),
  zone_id          uuid not null references public.delivery_zones (id),
  slot_date        date not null,
  window_label     text not null check (char_length(window_label) between 3 and 40),
  max_orders       integer not null check (max_orders >= 0),
  booked_orders    integer not null default 0 check (booked_orders >= 0),
  max_weight_kg    numeric(10, 3) not null check (max_weight_kg >= 0),
  booked_weight_kg numeric(10, 3) not null default 0 check (booked_weight_kg >= 0),
  is_active        boolean not null default true,
  created_at       timestamptz not null default now(),
  unique (zone_id, slot_date, window_label),
  constraint delivery_slots_within_capacity
    check (booked_orders <= max_orders and booked_weight_kg <= max_weight_kg)
);
create index delivery_slots_zone_date_idx on public.delivery_slots (zone_id, slot_date);

-- ----------------------------------------------------------- slaughter_batches
-- STRICTLY one species per batch.
create table public.slaughter_batches (
  id                      uuid primary key default gen_random_uuid(),
  batch_code              text not null unique check (batch_code ~ '^[A-Z0-9][A-Z0-9-]{3,30}[A-Z0-9]$'),
  meat_type_id            uuid not null references public.meat_types (id),
  handling_status         public.batch_handling_status not null,
  intake_date             date not null,
  slaughter_at            timestamptz not null,
  expires_at              timestamptz not null,
  animal_count            integer not null check (animal_count > 0),
  total_dressed_weight_kg numeric(10, 3) not null default 0 check (total_dressed_weight_kg >= 0),
  cold_room_zone          text check (cold_room_zone is null or char_length(cold_room_zone) <= 40),
  cold_room_temp_c        numeric(4, 1) check (cold_room_temp_c is null or cold_room_temp_c between -30 and 15),
  inspection_ref          text not null check (char_length(inspection_ref) between 3 and 60),
  notes                   text check (notes is null or char_length(notes) <= 1000),
  status                  public.batch_status not null default 'active',
  created_by              uuid not null references public.profiles (id),
  created_at              timestamptz not null default now(),
  unique (id, meat_type_id),
  constraint slaughter_batches_shelf_window check (expires_at > slaughter_at)
);
create index slaughter_batches_species_status_idx on public.slaughter_batches (meat_type_id, status);

create function public.tg_batch_handling_check()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_flag public.meat_handling_flag;
begin
  select handling_flag into v_flag from public.meat_types where id = new.meat_type_id;
  if new.handling_status = 'halal_certified' and v_flag is distinct from 'halal_eligible' then
    raise exception 'batch cannot be halal_certified: species is not halal-eligible' using errcode = '23514';
  end if;
  if v_flag = 'non_halal' and new.handling_status <> 'non_halal' then
    raise exception 'batch of a non-halal species must be marked non_halal' using errcode = '23514';
  end if;
  return new;
end
$$;
create trigger slaughter_batches_00_handling before insert or update of meat_type_id, handling_status
  on public.slaughter_batches for each row execute function public.tg_batch_handling_check();

-- --------------------------------------------------------------------- products
create table public.products (
  id                            uuid primary key default gen_random_uuid(),
  meat_type_id                  uuid not null,
  batch_id                      uuid not null,
  slug                          text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{2,80}$'),
  sku                           text not null unique check (sku ~ '^[A-Z0-9][A-Z0-9-]{3,38}[A-Z0-9]$'),
  category                      public.product_category not null,
  name_en                       text not null check (char_length(name_en) between 2 and 120),
  name_rw                       text not null check (char_length(name_rw) between 2 and 120),
  name_fr                       text not null check (char_length(name_fr) between 2 and 120),
  description_en                text check (description_en is null or char_length(description_en) <= 1000),
  description_rw                text check (description_rw is null or char_length(description_rw) <= 1000),
  description_fr                text check (description_fr is null or char_length(description_fr) <= 1000),
  image_url                     text check (image_url is null
                                  or image_url ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$'),
  cut_zone_key                  text check (cut_zone_key is null or cut_zone_key ~ '^[a-z][a-z0-9_]{1,31}$'),
  retail_price_rwf              bigint not null check (retail_price_rwf > 0),
  wholesale_price_rwf           bigint not null check (wholesale_price_rwf > 0),
  hospitality_price_rwf         bigint not null check (hospitality_price_rwf > 0),
  min_retail_kg                 numeric(8, 3) not null default 1 check (min_retail_kg > 0),
  min_wholesale_kg              numeric(8, 3) not null default 10 check (min_wholesale_kg > 0),
  step_kg                       numeric(6, 3) not null default 0.5 check (step_kg > 0),
  unit_type                     public.unit_type not null default 'kg',
  is_catch_weight               boolean not null default true,
  max_catch_weight_variance_pct numeric(4, 1) not null default 5 check (max_catch_weight_variance_pct between 0 and 25),
  available_kg                  numeric(12, 3) not null default 0 check (available_kg >= 0),
  reserved_kg                   numeric(12, 3) not null default 0 check (reserved_kg >= 0),
  storage_temp_c                numeric(4, 1) check (storage_temp_c is null or storage_temp_c between -30 and 15),
  is_published                  boolean not null default false,
  created_at                    timestamptz not null default now(),
  updated_at                    timestamptz not null default now(),
  -- composite integrity: a product's species MUST equal its batch's species
  constraint products_batch_species_fk
    foreign key (batch_id, meat_type_id) references public.slaughter_batches (id, meat_type_id),
  unique (id, batch_id),
  unique (id, batch_id, meat_type_id)
);
create index products_species_idx on public.products (meat_type_id);
create index products_batch_idx on public.products (batch_id);
create index products_published_idx on public.products (meat_type_id, category) where is_published;

comment on column public.products.available_kg is
  'Sellable stock (excludes reserved_kg). Ledger-driven: equals SUM(stock_movements.delta_available_kg).';
comment on column public.products.reserved_kg is
  'Held by unpaid orders. Ledger-driven: equals SUM(stock_movements.delta_reserved_kg).';

create function public.tg_products_stock_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(current_setting('humura.ledger_apply', true), '') <> 'on' then
    if tg_op = 'INSERT' and (new.available_kg <> 0 or new.reserved_kg <> 0) then
      raise exception 'products: initial stock must be booked through a batch_intake ledger movement'
        using errcode = '42501';
    end if;
    if tg_op = 'UPDATE' and (new.available_kg is distinct from old.available_kg
                             or new.reserved_kg is distinct from old.reserved_kg) then
      raise exception 'products: stock columns change only through stock_movements'
        using errcode = '42501';
    end if;
  end if;
  return new;
end
$$;
create trigger products_00_stock_guard before insert or update on public.products
  for each row execute function public.tg_products_stock_guard();
create trigger products_10_updated_at before update on public.products
  for each row execute function public.tg_set_updated_at();

-- ------------------------------------------------------------- grants and RLS
alter table public.meat_types        enable row level security;
alter table public.delivery_zones    enable row level security;
alter table public.delivery_slots    enable row level security;
alter table public.slaughter_batches enable row level security;
alter table public.products          enable row level security;

revoke all on table public.meat_types, public.delivery_zones, public.delivery_slots,
  public.slaughter_batches, public.products from public, anon, authenticated;

grant select on public.meat_types, public.delivery_zones, public.delivery_slots,
  public.slaughter_batches, public.products to authenticated;

grant insert (slug, name_en, name_rw, name_fr, handling_flag, segregation_group,
              default_storage_temp_min_c, default_storage_temp_max_c, default_shelf_life_hours,
              icon_key, cut_diagram_key, is_active, sort_order)
  on public.meat_types to authenticated;
grant update (name_en, name_rw, name_fr, handling_flag, segregation_group,
              default_storage_temp_min_c, default_storage_temp_max_c, default_shelf_life_hours,
              icon_key, cut_diagram_key, is_active, sort_order)
  on public.meat_types to authenticated;

grant insert (slug, name_en, name_rw, name_fr, fee_rwf, free_above_rwf, min_order_kg,
              estimated_window, is_pickup, is_active)
  on public.delivery_zones to authenticated;
grant update (name_en, name_rw, name_fr, fee_rwf, free_above_rwf, min_order_kg,
              estimated_window, is_active)
  on public.delivery_zones to authenticated;

grant insert (zone_id, slot_date, window_label, max_orders, max_weight_kg, is_active)
  on public.delivery_slots to authenticated;
grant update (window_label, max_orders, max_weight_kg, is_active)
  on public.delivery_slots to authenticated;

grant insert (batch_code, meat_type_id, handling_status, intake_date, slaughter_at, expires_at,
              animal_count, total_dressed_weight_kg, cold_room_zone, cold_room_temp_c,
              inspection_ref, notes, status, created_by)
  on public.slaughter_batches to authenticated;
grant update (status, expires_at, cold_room_zone, cold_room_temp_c, inspection_ref, notes)
  on public.slaughter_batches to authenticated;

grant insert (meat_type_id, batch_id, slug, sku, category, name_en, name_rw, name_fr,
              description_en, description_rw, description_fr, image_url, cut_zone_key,
              retail_price_rwf, wholesale_price_rwf, hospitality_price_rwf,
              min_retail_kg, min_wholesale_kg, step_kg, unit_type, is_catch_weight,
              max_catch_weight_variance_pct, storage_temp_c, is_published)
  on public.products to authenticated;
grant update (slug, category, name_en, name_rw, name_fr, description_en, description_rw, description_fr,
              image_url, cut_zone_key, retail_price_rwf, wholesale_price_rwf, hospitality_price_rwf,
              min_retail_kg, min_wholesale_kg, step_kg, unit_type, is_catch_weight,
              max_catch_weight_variance_pct, storage_temp_c, is_published)
  on public.products to authenticated;

-- meat_types: every signed-in user may read ACTIVE species (onboarding asks for preferred meats)
create policy meat_types_select on public.meat_types for select to authenticated
  using (is_active or (select public.current_staff_role()) is not null);
create policy meat_types_insert on public.meat_types for insert to authenticated
  with check ((select public.has_any_role(array['super_admin', 'factory_manager']::public.app_role[])));
create policy meat_types_update on public.meat_types for update to authenticated
  using ((select public.has_any_role(array['super_admin', 'factory_manager']::public.app_role[])))
  with check ((select public.has_any_role(array['super_admin', 'factory_manager']::public.app_role[])));
create policy meat_types_staff_requires_aal2 on public.meat_types as restrictive for all to authenticated
  using ((select public.current_staff_role()) is null or (select public.is_aal2()));

-- delivery_zones: active zones are readable by any signed-in user (onboarding, checkout)
create policy delivery_zones_select on public.delivery_zones for select to authenticated
  using (is_active or (select public.current_staff_role()) is not null);
create policy delivery_zones_insert on public.delivery_zones for insert to authenticated
  with check ((select public.has_any_role(array['super_admin']::public.app_role[])));
create policy delivery_zones_update on public.delivery_zones for update to authenticated
  using ((select public.has_any_role(array['super_admin']::public.app_role[])))
  with check ((select public.has_any_role(array['super_admin']::public.app_role[])));
create policy delivery_zones_staff_requires_aal2 on public.delivery_zones as restrictive for all to authenticated
  using ((select public.current_staff_role()) is null or (select public.is_aal2()));

-- delivery_slots: approved clients see open future slots; dispatcher/admin manage capacity
create policy delivery_slots_select on public.delivery_slots for select to authenticated
  using ((is_active and slot_date >= current_date and (select public.is_approved_client()))
         or (select public.current_staff_role()) is not null);
create policy delivery_slots_insert on public.delivery_slots for insert to authenticated
  with check ((select public.has_any_role(array['super_admin', 'dispatcher']::public.app_role[])));
create policy delivery_slots_update on public.delivery_slots for update to authenticated
  using ((select public.has_any_role(array['super_admin', 'dispatcher']::public.app_role[])))
  with check ((select public.has_any_role(array['super_admin', 'dispatcher']::public.app_role[])));
create policy delivery_slots_staff_requires_aal2 on public.delivery_slots as restrictive for all to authenticated
  using ((select public.current_staff_role()) is null or (select public.is_aal2()));

-- slaughter_batches: factory data, staff only. Clients see freshness through get_catalog().
create policy slaughter_batches_select on public.slaughter_batches for select to authenticated
  using ((select public.has_any_role(array['super_admin', 'factory_manager', 'finance_officer', 'dispatcher']::public.app_role[])));
create policy slaughter_batches_insert on public.slaughter_batches for insert to authenticated
  with check ((select public.has_any_role(array['super_admin', 'factory_manager']::public.app_role[]))
              and created_by = (select auth.uid()));
create policy slaughter_batches_update on public.slaughter_batches for update to authenticated
  using ((select public.has_any_role(array['super_admin', 'factory_manager']::public.app_role[])))
  with check ((select public.has_any_role(array['super_admin', 'factory_manager']::public.app_role[])));
create policy slaughter_batches_staff_requires_aal2 on public.slaughter_batches as restrictive for all to authenticated
  using ((select public.current_staff_role()) is null or (select public.is_aal2()));

-- products: all three tier prices are staff-only; clients read through get_catalog()
create policy products_select on public.products for select to authenticated
  using ((select public.has_any_role(array['super_admin', 'factory_manager', 'finance_officer', 'dispatcher']::public.app_role[])));
create policy products_insert on public.products for insert to authenticated
  with check ((select public.has_any_role(array['super_admin', 'factory_manager']::public.app_role[])));
create policy products_update on public.products for update to authenticated
  using ((select public.has_any_role(array['super_admin', 'factory_manager']::public.app_role[])))
  with check ((select public.has_any_role(array['super_admin', 'factory_manager']::public.app_role[])));
create policy products_staff_requires_aal2 on public.products as restrictive for all to authenticated
  using ((select public.current_staff_role()) is null or (select public.is_aal2()));
