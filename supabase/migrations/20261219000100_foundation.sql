-- =============================================================================
-- 20261219000100_foundation.sql
-- HUMURA Trading Ltd - foundation: closed-by-default privileges, enums and the
-- small shared helpers every later migration builds on. No business table here.
-- =============================================================================

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

-- -----------------------------------------------------------------------------
-- Zero-trust defaults.
-- A hosted Supabase project pre-grants ALL on future public tables/functions to
-- anon + authenticated + service_role and leaves function EXECUTE open to PUBLIC.
-- Close both doors here: every table then needs an explicit GRANT in its own
-- migration, and every function needs an explicit GRANT EXECUTE.
-- (service_role keeps its default TABLE privileges: it is the server-only key
--  that bypasses RLS; ledgers are still made immutable even for it.)
-- -----------------------------------------------------------------------------
alter default privileges for role postgres revoke execute on functions from public;
alter default privileges for role postgres in schema public
  revoke execute on functions from anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public
  revoke all on sequences from anon, authenticated;

-- -----------------------------------------------------------------------------
-- Enumerations
-- -----------------------------------------------------------------------------
create type public.app_role as enum
  ('client', 'super_admin', 'factory_manager', 'finance_officer', 'gate_officer', 'dispatcher');

create type public.account_status as enum
  ('incomplete_profile', 'pending_approval', 'approved', 'rejected', 'suspended');

create type public.buyer_tier as enum ('retail', 'wholesale', 'hospitality');

create type public.entity_type as enum
  ('individual_shop', 'sole_trader', 'company_ltd', 'cooperative', 'institution');

create type public.cold_storage_type as enum
  ('deep_freezer', 'chiller_fridge', 'same_day_turnover', 'cold_room', 'none');

create type public.transport_type as enum
  ('own_refrigerated_truck', 'insulated_van', 'humura_delivery', 'pickup_self');

create type public.handling_pref as enum ('halal_certified', 'standard_inspected', 'any');

create type public.gate_device_status as enum ('active', 'revoked');

create type public.meat_handling_flag as enum ('halal_eligible', 'non_halal', 'standard');

create type public.batch_handling_status as enum ('halal_certified', 'non_halal', 'standard_inspected');

create type public.batch_status as enum ('active', 'depleted', 'expired', 'quarantined');

create type public.product_category as enum ('carcass', 'primal_cut', 'offal', 'bones', 'processed');

create type public.unit_type as enum ('kg', 'whole', 'half', 'quarter', 'box', 'crate', 'piece');

create type public.movement_type as enum
  ('batch_intake', 'reserve', 'release_expired', 'sale_commit', 'catch_weight_adjust',
   'spoilage_writeoff', 'manual_adjust', 'return_restock');

create type public.fulfillment_type as enum ('delivery', 'factory_pickup');

create type public.payment_status as enum
  ('pending', 'awaiting_verification', 'paid', 'partially_refunded', 'failed', 'refunded');

create type public.order_status as enum
  ('pending_payment', 'reserved', 'confirmed', 'preparing', 'packed_weighed',
   'ready_for_pickup', 'out_for_delivery', 'delivered', 'cancelled');

create type public.payment_attempt_status as enum
  ('initiated', 'pending', 'succeeded', 'failed', 'expired', 'awaiting_verification',
   'rejected', 'partially_refunded', 'refunded');

create type public.approval_entity as enum
  ('manual_payment', 'refund', 'stock_writeoff', 'manual_adjust');

create type public.approval_status as enum ('pending', 'approved', 'rejected');

create type public.gate_direction as enum ('entry', 'exit');

create type public.gate_result as enum ('verified', 'pending', 'blocked', 'invalid');

create type public.gate_method as enum ('qr', 'manual_code', 'offline_sync');

-- -----------------------------------------------------------------------------
-- Shared trigger functions (SECURITY INVOKER, empty search_path)
-- -----------------------------------------------------------------------------
create function public.tg_set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end
$$;

-- Append-only guard for the four immutable ledgers: blocks UPDATE, DELETE and
-- TRUNCATE for EVERY role, service_role included.
create function public.tg_forbid_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception '% is append-only: % is not allowed', tg_table_name, tg_op
    using errcode = '42501';
end
$$;

-- -----------------------------------------------------------------------------
-- Per-year counters (order numbers, delivery numbers). Internal only.
-- -----------------------------------------------------------------------------
create table public.counters (
  name       text    not null check (name ~ '^[a-z_]{1,32}$'),
  year       integer not null check (year between 2000 and 2999),
  last_value bigint  not null default 0 check (last_value >= 0),
  primary key (name, year)
);

alter table public.counters enable row level security;
revoke all on table public.counters from public, anon, authenticated, service_role;
-- No policies on purpose: only SECURITY DEFINER functions owned by postgres touch it.

create function public._next_counter(p_name text, p_year integer)
returns bigint
language sql
volatile
security definer
set search_path = ''
as $$
  insert into public.counters as c (name, year, last_value)
  values (p_name, p_year, 1)
  on conflict (name, year) do update set last_value = c.last_value + 1
  returning c.last_value
$$;

-- -----------------------------------------------------------------------------
-- CSPRNG helpers. Rejection sampling keeps the distribution exactly uniform
-- (31 does not divide 256, so bytes >= 248 are discarded).
-- -----------------------------------------------------------------------------
create function public._random_string(p_alphabet text, p_len integer)
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_n     integer := length(p_alphabet);
  v_limit integer := 256 - (256 % length(p_alphabet));
  v_out   text := '';
  v_bytes bytea;
  v_b     integer;
  i       integer;
begin
  if p_len < 1 or v_n < 2 or v_n > 256 then
    raise exception '_random_string: invalid arguments';
  end if;
  while length(v_out) < p_len loop
    v_bytes := extensions.gen_random_bytes(32);
    for i in 0..31 loop
      v_b := get_byte(v_bytes, i);
      if v_b < v_limit then
        v_out := v_out || substr(p_alphabet, (v_b % v_n) + 1, 1);
        exit when length(v_out) = p_len;
      end if;
    end loop;
  end loop;
  return v_out;
end
$$;

-- Uniform 6-digit PIN (000000-999999) from 32 random bits, rejecting the tail.
create function public._random_pin()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_bytes bytea;
  v_val   bigint;
begin
  loop
    v_bytes := extensions.gen_random_bytes(4);
    v_val := (get_byte(v_bytes, 0)::bigint << 24) + (get_byte(v_bytes, 1)::bigint << 16)
           + (get_byte(v_bytes, 2)::bigint << 8)  +  get_byte(v_bytes, 3)::bigint;
    exit when v_val < 4294000000;            -- 4294 * 1,000,000: largest multiple that fits
  end loop;
  return lpad((v_val % 1000000)::text, 6, '0');
end
$$;

-- Constant-time equality for two strings (hashes). Always inspects every byte of
-- the longer input so timing does not reveal where the first difference sits.
-- Different lengths or NULLs never match (get_byte raises past the end, so each
-- read is guarded by an explicit length check rather than relying on coalesce).
create function public._constant_time_eq(a text, b text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  ba   bytea := convert_to(coalesce(a, ''), 'UTF8');
  bb   bytea := convert_to(coalesce(b, ''), 'UTF8');
  la   integer := length(ba);
  lb   integer := length(bb);
  diff integer;
  i    integer;
begin
  diff := la # lb;
  for i in 0..greatest(la, lb) - 1 loop
    diff := diff | ((case when i < la then get_byte(ba, i) else 0 end)
                  # (case when i < lb then get_byte(bb, i) else 0 end));
  end loop;
  return diff = 0 and a is not null and b is not null;
end
$$;
