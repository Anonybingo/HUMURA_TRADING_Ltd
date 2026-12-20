-- =============================================================================
-- 20261219000500_ledgers_audit.sql
-- stock_movements (append-only ledger that DRIVES products.available_kg/reserved_kg),
-- gate_logs and audit_logs (append-only), notifications, audit triggers.
-- =============================================================================

-- -------------------------------------------------------------- stock_movements
create table public.stock_movements (
  id                 bigint generated always as identity primary key,
  product_id         uuid not null,
  batch_id           uuid not null,
  order_id           uuid references public.orders (id),
  movement_type      public.movement_type not null,
  delta_available_kg numeric(12, 3) not null,
  delta_reserved_kg  numeric(12, 3) not null,
  reason             text check (reason is null or char_length(reason) <= 300),
  approved_by        uuid references public.profiles (id),
  actor_id           uuid references public.profiles (id),
  created_at         timestamptz not null default now(),
  constraint stock_movements_product_fk
    foreign key (product_id, batch_id) references public.products (id, batch_id),
  constraint stock_movements_not_empty check (delta_available_kg <> 0 or delta_reserved_kg <> 0),
  constraint stock_movements_shape check (
    case movement_type
      when 'batch_intake'        then delta_available_kg > 0 and delta_reserved_kg = 0
      when 'reserve'             then delta_available_kg < 0 and delta_reserved_kg = -delta_available_kg
      when 'release_expired'     then delta_available_kg > 0 and delta_reserved_kg = -delta_available_kg
      when 'sale_commit'         then delta_available_kg = 0 and delta_reserved_kg < 0
      when 'catch_weight_adjust' then delta_reserved_kg = 0
      when 'spoilage_writeoff'   then delta_available_kg < 0 and delta_reserved_kg = 0
      when 'manual_adjust'       then delta_reserved_kg = 0
      when 'return_restock'      then delta_available_kg > 0 and delta_reserved_kg = 0
    end),
  constraint stock_movements_order_link check (
    movement_type not in ('reserve', 'release_expired', 'sale_commit', 'catch_weight_adjust', 'return_restock')
    or order_id is not null)
);
create index stock_movements_product_idx on public.stock_movements (product_id);
create index stock_movements_order_idx on public.stock_movements (order_id) where order_id is not null;
create index stock_movements_batch_idx on public.stock_movements (batch_id);

-- The ONLY writer of products.available_kg / reserved_kg. A movement row and its
-- effect on the product are one atomic statement, so drift is impossible by construction.
create function public.tg_stock_movement_apply()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  perform set_config('humura.ledger_apply', 'on', true);
  update public.products p
     set available_kg = p.available_kg + new.delta_available_kg,
         reserved_kg  = p.reserved_kg  + new.delta_reserved_kg
   where p.id = new.product_id and p.batch_id = new.batch_id;
  perform set_config('humura.ledger_apply', 'off', true);
  return new;
end
$$;

create trigger stock_movements_20_apply after insert on public.stock_movements
  for each row execute function public.tg_stock_movement_apply();
create trigger stock_movements_00_immutable before update or delete on public.stock_movements
  for each row execute function public.tg_forbid_mutation();
create trigger stock_movements_01_no_truncate before truncate on public.stock_movements
  for each statement execute function public.tg_forbid_mutation();

-- Internal entry point used by every RPC (and by seeds/tests running as the owner).
create function public._apply_stock_movement(
  p_product_id uuid,
  p_type public.movement_type,
  p_delta_available numeric,
  p_delta_reserved numeric,
  p_order_id uuid default null,
  p_reason text default null,
  p_approved_by uuid default null
)
returns bigint
language plpgsql security definer
set search_path = ''
as $$
declare
  v_batch uuid;
  v_id    bigint;
begin
  select batch_id into v_batch from public.products where id = p_product_id;
  if v_batch is null then
    raise exception 'HM_UNKNOWN_PRODUCT' using errcode = '23503';
  end if;
  insert into public.stock_movements
    (product_id, batch_id, order_id, movement_type, delta_available_kg, delta_reserved_kg,
     reason, approved_by, actor_id)
  values
    (p_product_id, v_batch, p_order_id, p_type, p_delta_available, p_delta_reserved,
     p_reason, p_approved_by, (select auth.uid()))
  returning id into v_id;
  return v_id;
end
$$;

-- -------------------------------------------------------------------- gate_logs
create table public.gate_logs (
  id                  bigint generated always as identity primary key,
  client_id           uuid references public.profiles (id),
  device_id           uuid references public.gate_devices (id),
  code_entered        text check (code_entered is null or char_length(code_entered) <= 40),
  order_id            uuid references public.orders (id),
  direction           public.gate_direction not null,
  result              public.gate_result not null,
  verification_method public.gate_method not null,
  vehicle_plate       text check (vehicle_plate is null or vehicle_plate ~ '^[A-Z0-9][A-Z0-9 -]{1,10}[A-Z0-9]$'),
  note                text check (note is null or char_length(note) <= 300),
  scanned_by          uuid not null references public.profiles (id),
  scanned_at          timestamptz not null default now(),
  synced_at           timestamptz
);
create index gate_logs_client_idx on public.gate_logs (client_id, scanned_at desc) where client_id is not null;
create index gate_logs_device_idx on public.gate_logs (device_id, scanned_at desc) where device_id is not null;
create index gate_logs_scanned_by_idx on public.gate_logs (scanned_by, scanned_at desc);

create trigger gate_logs_00_immutable before update or delete on public.gate_logs
  for each row execute function public.tg_forbid_mutation();
create trigger gate_logs_01_no_truncate before truncate on public.gate_logs
  for each statement execute function public.tg_forbid_mutation();

-- ------------------------------------------------------------------- audit_logs
create table public.audit_logs (
  id           bigint generated always as identity primary key,
  actor_id     uuid,                     -- deliberately NO foreign key: audit outlives users
  action       text not null check (char_length(action) between 3 and 80),
  entity_type  text not null check (char_length(entity_type) <= 60),
  entity_id    text check (entity_id is null or char_length(entity_id) <= 80),
  before_state jsonb,
  after_state  jsonb,
  created_at   timestamptz not null default now()
);
create index audit_logs_entity_idx on public.audit_logs (entity_type, entity_id, created_at desc);
create index audit_logs_actor_idx on public.audit_logs (actor_id, created_at desc) where actor_id is not null;

create trigger audit_logs_00_immutable before update or delete on public.audit_logs
  for each row execute function public.tg_forbid_mutation();
create trigger audit_logs_01_no_truncate before truncate on public.audit_logs
  for each statement execute function public.tg_forbid_mutation();

create function public._audit(
  p_action text, p_entity_type text, p_entity_id text, p_before jsonb, p_after jsonb
)
returns void
language sql security definer
set search_path = ''
as $$
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, before_state, after_state)
  values ((select auth.uid()), p_action, p_entity_type, p_entity_id, p_before, p_after)
$$;

-- Keep secrets/PII out of the audit trail: signatures and device hashes are dropped, TIN masked.
create function public._audit_redact(p_table text, p_row jsonb)
returns jsonb
language sql immutable
set search_path = ''
as $$
  select case
    when p_row is null then null
    when p_table = 'business_profiles' and p_row ? 'tin_number' and p_row ->> 'tin_number' is not null
      then jsonb_set(p_row, '{tin_number}', to_jsonb('******' || right(p_row ->> 'tin_number', 3)))
    else p_row
  end - 'qr_signature' - 'device_fingerprint_hash'
$$;

create function public.tg_audit_row_change()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
  v_row jsonb := coalesce(v_new, v_old);
begin
  if tg_op = 'UPDATE' and (v_old - 'updated_at') = (v_new - 'updated_at') then
    return null;
  end if;
  insert into public.audit_logs (actor_id, action, entity_type, entity_id, before_state, after_state)
  values (
    (select auth.uid()),
    lower(tg_op) || ':' || tg_table_name,
    tg_table_name,
    coalesce(v_row ->> 'id', v_row ->> 'profile_id', v_row ->> 'key'),
    public._audit_redact(tg_table_name, v_old),
    public._audit_redact(tg_table_name, v_new)
  );
  return null;
end
$$;

create trigger profiles_90_audit after insert or update or delete on public.profiles
  for each row execute function public.tg_audit_row_change();
create trigger business_profiles_90_audit after insert or update or delete on public.business_profiles
  for each row execute function public.tg_audit_row_change();
create trigger gate_devices_90_audit after insert or update or delete on public.gate_devices
  for each row execute function public.tg_audit_row_change();
create trigger app_settings_90_audit after update on public.app_settings
  for each row execute function public.tg_audit_row_change();
create trigger meat_types_90_audit after insert or update or delete on public.meat_types
  for each row execute function public.tg_audit_row_change();
create trigger delivery_zones_90_audit after insert or update or delete on public.delivery_zones
  for each row execute function public.tg_audit_row_change();
create trigger delivery_slots_90_audit after insert or update of window_label, max_orders, max_weight_kg, is_active
  on public.delivery_slots for each row execute function public.tg_audit_row_change();
create trigger slaughter_batches_90_audit after insert or update or delete on public.slaughter_batches
  for each row execute function public.tg_audit_row_change();
-- products: audit catalog edits but NOT the stock columns (the ledger covers those)
create trigger products_90_audit_ins after insert on public.products
  for each row execute function public.tg_audit_row_change();
create trigger products_91_audit_upd after update of slug, category, name_en, name_rw, name_fr,
  retail_price_rwf, wholesale_price_rwf, hospitality_price_rwf, min_retail_kg, min_wholesale_kg,
  step_kg, unit_type, is_catch_weight, max_catch_weight_variance_pct, is_published
  on public.products for each row execute function public.tg_audit_row_change();
create trigger pending_approvals_90_audit after insert or update on public.pending_approvals
  for each row execute function public.tg_audit_row_change();

-- ---------------------------------------------------------------- notifications
create table public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles (id) on delete cascade,
  title      text not null check (char_length(title) between 1 and 160),
  body       text check (body is null or char_length(body) <= 1000),
  channel    text not null default 'in_app' check (channel in ('in_app', 'email', 'sms')),
  read_at    timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);

-- ------------------------------------------------------------- grants and RLS
alter table public.stock_movements enable row level security;
alter table public.gate_logs       enable row level security;
alter table public.audit_logs      enable row level security;
alter table public.notifications   enable row level security;

revoke all on table public.stock_movements, public.gate_logs, public.audit_logs, public.notifications
  from public, anon, authenticated;
-- append-only means append-only for EVERY role, the server key included
revoke update, delete, truncate on table public.stock_movements, public.gate_logs, public.audit_logs
  from service_role;

grant select on public.stock_movements, public.gate_logs, public.audit_logs, public.notifications
  to authenticated;
grant update (read_at) on public.notifications to authenticated;

create policy stock_movements_select on public.stock_movements for select to authenticated
  using ((select public.has_any_role(array['super_admin', 'factory_manager', 'finance_officer']::public.app_role[])));
create policy stock_movements_staff_requires_aal2 on public.stock_movements as restrictive for all to authenticated
  using ((select public.current_staff_role()) is null or (select public.is_aal2()));

create policy gate_logs_select_admin on public.gate_logs for select to authenticated
  using ((select public.has_any_role(array['super_admin']::public.app_role[])));
create policy gate_logs_select_own_scans on public.gate_logs for select to authenticated
  using (scanned_by = (select auth.uid()) and (select public.has_any_role(array['gate_officer']::public.app_role[])));
create policy gate_logs_staff_requires_aal2 on public.gate_logs as restrictive for all to authenticated
  using ((select public.current_staff_role()) is null or (select public.is_aal2()));

create policy audit_logs_select_admin on public.audit_logs for select to authenticated
  using ((select public.has_any_role(array['super_admin']::public.app_role[])));
create policy audit_logs_staff_requires_aal2 on public.audit_logs as restrictive for all to authenticated
  using ((select public.current_staff_role()) is null or (select public.is_aal2()));

create policy notifications_select_own on public.notifications for select to authenticated
  using (user_id = (select auth.uid()));
create policy notifications_update_own on public.notifications for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy notifications_staff_requires_aal2 on public.notifications as restrictive for all to authenticated
  using (user_id = (select auth.uid())
         or (select public.current_staff_role()) is null
         or (select public.is_aal2()));
