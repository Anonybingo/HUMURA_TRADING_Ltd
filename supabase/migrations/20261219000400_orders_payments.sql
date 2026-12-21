-- =============================================================================
-- 20261219000400_orders_payments.sql
-- orders, order_items, payments, payment_events (immutable), pending_approvals.
-- Nobody writes these tables directly: every state change goes through the
-- SECURITY DEFINER RPCs (reserve_order_stock, confirm_order_payment, ...).
-- =============================================================================

-- --------------------------------------------------------------------- orders
create table public.orders (
  id                           uuid primary key default gen_random_uuid(),
  order_number                 text not null unique check (order_number ~ '^HMR-ORD-[0-9]{4}-[0-9]{6,}$'),
  delivery_number              text unique check (delivery_number is null or delivery_number ~ '^HMR-DEL-[0-9]{4}-[0-9]{5,}$'),
  delivery_pin_issued_at       timestamptz,
  delivery_pin_failed_attempts integer not null default 0 check (delivery_pin_failed_attempts >= 0),
  delivery_pin_locked_at       timestamptz,
  client_id                    uuid not null references public.profiles (id),
  client_request_id            uuid,
  zone_id                      uuid not null references public.delivery_zones (id),
  slot_id                      uuid references public.delivery_slots (id),
  fulfillment_type             public.fulfillment_type not null,
  delivery_address             text check (delivery_address is null or char_length(delivery_address) between 5 and 300),
  subtotal_rwf                 bigint not null check (subtotal_rwf >= 0),
  delivery_fee_rwf             bigint not null default 0 check (delivery_fee_rwf >= 0),
  catch_weight_delta_rwf       bigint not null default 0,
  total_rwf                    bigint not null check (total_rwf >= 0),
  payment_method               text not null check (payment_method in ('irembopay', 'mock_irembopay', 'bank_transfer')),
  payment_status               public.payment_status not null default 'pending',
  order_status                 public.order_status not null default 'pending_payment',
  dispatch_temp_c              numeric(4, 1) check (dispatch_temp_c is null or dispatch_temp_c between -30 and 15),
  arrival_temp_c               numeric(4, 1) check (arrival_temp_c is null or arrival_temp_c between -30 and 15),
  requires_segregated_crate    boolean not null default false,
  stock_expires_at             timestamptz,
  created_at                   timestamptz not null default now(),
  updated_at                   timestamptz not null default now(),
  unique (client_id, client_request_id),
  constraint orders_total_math check (total_rwf = subtotal_rwf + delivery_fee_rwf + catch_weight_delta_rwf),
  constraint orders_delivery_needs_slot_and_address check (
    fulfillment_type <> 'delivery' or (slot_id is not null and delivery_address is not null)),
  constraint orders_confirmed_has_delivery_number check (
    order_status in ('pending_payment', 'reserved', 'cancelled') or delivery_number is not null),
  constraint orders_pin_lock_needs_pin check (delivery_pin_locked_at is null or delivery_pin_issued_at is not null)
);

comment on column public.orders.delivery_pin_issued_at is
  'When the client last issued the 6-digit pickup/delivery PIN. The salted hash is NOT on this table: see order_pin_secrets.';
comment on column public.orders.order_status is
  'pending_payment = online checkout holding stock (20 min); reserved = bank-transfer order holding stock (24 h); '
  'confirmed -> preparing -> packed_weighed -> ready_for_pickup | out_for_delivery -> delivered; cancelled releases stock.';

create index orders_client_idx on public.orders (client_id, created_at desc);
create index orders_status_idx on public.orders (order_status);
create index orders_open_holds_idx on public.orders (stock_expires_at)
  where order_status in ('pending_payment', 'reserved');
create index orders_slot_idx on public.orders (slot_id) where slot_id is not null;
create index orders_zone_idx on public.orders (zone_id);

create trigger orders_10_updated_at before update on public.orders
  for each row execute function public.tg_set_updated_at();

-- The PIN hash is kept apart from `orders`: order rows are readable by the client, by staff and by
-- Realtime subscribers, and a 6-digit PIN has only 10^6 values, so a hash that can be read can be
-- brute-forced offline (a dispatcher could then "deliver" an order without the customer). This table
-- has RLS on, no policy and no API grant at all: only the SECURITY DEFINER PIN functions touch it.
create table public.order_pin_secrets (
  order_id   uuid primary key references public.orders (id) on delete cascade,
  pin_hash   text not null,
  created_at timestamptz not null default now()
);
alter table public.order_pin_secrets enable row level security;
revoke all on table public.order_pin_secrets from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------- order_items
create table public.order_items (
  id                          uuid primary key default gen_random_uuid(),
  order_id                    uuid not null references public.orders (id),
  product_id                  uuid not null,
  batch_id                    uuid not null,
  meat_type_id                uuid not null,
  ordered_weight_kg           numeric(10, 3) not null check (ordered_weight_kg > 0),
  actual_dispatched_weight_kg numeric(10, 3) check (actual_dispatched_weight_kg is null or actual_dispatched_weight_kg > 0),
  unit_price_rwf              bigint not null check (unit_price_rwf > 0),
  line_total_rwf              bigint not null check (line_total_rwf >= 0),
  tier_applied                public.buyer_tier not null,
  handling_status_snapshot    public.batch_handling_status not null,
  unique (order_id, product_id),
  constraint order_items_product_fk
    foreign key (product_id, batch_id, meat_type_id)
    references public.products (id, batch_id, meat_type_id)
);
create index order_items_order_idx on public.order_items (order_id);
create index order_items_product_idx on public.order_items (product_id);

-------------------------------------------------------------------- payments
create table public.payments (
  id                  uuid primary key default gen_random_uuid(),
  order_id            uuid not null references public.orders (id),
  provider            text not null check (provider in ('irembopay', 'mock_irembopay', 'manual_bank_transfer')),
  idempotency_key     text not null unique check (char_length(idempotency_key) between 8 and 80),
  external_invoice_id text check (external_invoice_id is null or char_length(external_invoice_id) <= 120),
  external_ref        text check (external_ref is null or char_length(external_ref) <= 120),
  amount_rwf          bigint not null check (amount_rwf > 0),
  currency            text not null default 'RWF' check (currency in ('RWF', 'USD', 'EUR', 'GBP')),
  status              public.payment_attempt_status not null default 'initiated',
  refunded_rwf        bigint not null default 0 check (refunded_rwf >= 0),
  settlement_batch_date date,
  receipt_doc_path    text check (receipt_doc_path is null
                        or receipt_doc_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|jpg|png)$'),
  raw_webhook_meta    jsonb,
  created_by          uuid references public.profiles (id),
  verified_by         uuid references public.profiles (id),
  verified_at         timestamptz,
  created_at          timestamptz not null default now(),
  constraint payments_refund_within_amount check (refunded_rwf <= amount_rwf),
  constraint payments_manual_success_is_verified check (
    provider <> 'manual_bank_transfer' or status not in ('succeeded', 'refunded', 'partially_refunded')
    or (verified_by is not null and verified_at is not null))
);
create unique index payments_provider_ref_uidx on public.payments (provider, external_ref)
  where external_ref is not null;
create index payments_order_idx on public.payments (order_id);
create index payments_open_idx on public.payments (created_at) where status in ('initiated', 'pending');

-- -------------------------------------------------------------- payment_events
-- Append-only. The webhook handler claims an event by inserting it (external_event_id
-- UNIQUE) inside the same transaction that applies it, so a duplicate delivery is a no-op.
create table public.payment_events (
  id                bigint generated always as identity primary key,
  provider          text not null check (provider in ('irembopay', 'mock_irembopay', 'manual_bank_transfer')),
  external_event_id text not null unique check (char_length(external_event_id) between 3 and 200),
  payload           jsonb not null,
  signature_valid   boolean not null,
  processed_at      timestamptz,
  error_note        text check (error_note is null or char_length(error_note) <= 500),
  created_at        timestamptz not null default now()
);

create trigger payment_events_00_immutable before update or delete on public.payment_events
  for each row execute function public.tg_forbid_mutation();
create trigger payment_events_01_no_truncate before truncate on public.payment_events
  for each statement execute function public.tg_forbid_mutation();

-- ------------------------------------------------------------ pending_approvals
create table public.pending_approvals (
  id           uuid primary key default gen_random_uuid(),
  entity_type  public.approval_entity not null,
  entity_id    uuid not null,
  amount_or_kg numeric(14, 3) not null check (amount_or_kg >= 0),
  requested_by uuid not null references public.profiles (id),
  approved_by  uuid references public.profiles (id),
  status       public.approval_status not null default 'pending',
  note         text check (note is null or char_length(note) <= 500),
  payload      jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now(),
  decided_at   timestamptz,
  -- four-eyes: the decider can never be the requester
  constraint pending_approvals_four_eyes check (approved_by is null or approved_by <> requested_by),
  constraint pending_approvals_decision_consistent check (
    (status = 'pending') = (approved_by is null and decided_at is null))
);
create index pending_approvals_open_idx on public.pending_approvals (entity_type, created_at)
  where status = 'pending';
create index pending_approvals_entity_idx on public.pending_approvals (entity_type, entity_id);

-- ------------------------------------------------------------- grants and RLS
alter table public.orders             enable row level security;
alter table public.order_items        enable row level security;
alter table public.payments           enable row level security;
alter table public.payment_events     enable row level security;
alter table public.pending_approvals  enable row level security;

revoke all on table public.orders, public.order_items, public.payments,
  public.payment_events, public.pending_approvals from public, anon, authenticated;
-- the ledger-like event table is immutable even for the server key
revoke update, delete, truncate on table public.payment_events from service_role;

grant select on public.orders, public.order_items, public.payment_events,
  public.pending_approvals to authenticated;
-- raw gateway metadata and idempotency keys are not exposed through the user-facing API
grant select (id, order_id, provider, external_invoice_id, external_ref, amount_rwf, currency, status,
              refunded_rwf, settlement_batch_date, receipt_doc_path, created_by, verified_by,
              verified_at, created_at)
  on public.payments to authenticated;

create policy orders_select_own on public.orders for select to authenticated
  using (client_id = (select auth.uid()));
create policy orders_select_staff on public.orders for select to authenticated
  using ((select public.has_any_role(array['super_admin', 'factory_manager', 'finance_officer', 'dispatcher']::public.app_role[])));
create policy orders_staff_requires_aal2 on public.orders as restrictive for all to authenticated
  using ((select public.current_staff_role()) is null or (select public.is_aal2()));

create policy order_items_select_own on public.order_items for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id and o.client_id = (select auth.uid())));
create policy order_items_select_staff on public.order_items for select to authenticated
  using ((select public.has_any_role(array['super_admin', 'factory_manager', 'finance_officer', 'dispatcher']::public.app_role[])));
create policy order_items_staff_requires_aal2 on public.order_items as restrictive for all to authenticated
  using ((select public.current_staff_role()) is null or (select public.is_aal2()));

create policy payments_select_own on public.payments for select to authenticated
  using (exists (select 1 from public.orders o where o.id = order_id and o.client_id = (select auth.uid())));
create policy payments_select_finance on public.payments for select to authenticated
  using ((select public.has_any_role(array['super_admin', 'finance_officer']::public.app_role[])));
create policy payments_staff_requires_aal2 on public.payments as restrictive for all to authenticated
  using ((select public.current_staff_role()) is null or (select public.is_aal2()));

create policy payment_events_select_finance on public.payment_events for select to authenticated
  using ((select public.has_any_role(array['super_admin', 'finance_officer']::public.app_role[])));
create policy payment_events_staff_requires_aal2 on public.payment_events as restrictive for all to authenticated
  using ((select public.current_staff_role()) is null or (select public.is_aal2()));

create policy pending_approvals_select on public.pending_approvals for select to authenticated
  using (
    (select public.has_any_role(array['super_admin']::public.app_role[]))
    or ((select public.has_any_role(array['finance_officer']::public.app_role[]))
        and entity_type in ('manual_payment', 'refund'))
    or ((select public.has_any_role(array['factory_manager']::public.app_role[]))
        and entity_type in ('stock_writeoff', 'manual_adjust')));
create policy pending_approvals_staff_requires_aal2 on public.pending_approvals as restrictive for all to authenticated
  using ((select public.current_staff_role()) is null or (select public.is_aal2()));

-- live order tracking (Realtime honours the RLS policies above)
alter publication supabase_realtime add table public.orders;
