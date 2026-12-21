-- =============================================================================
-- 20261219001200_fk_indexes_and_cron_housekeeping.sql
-- Forward-only follow-up found by running the Supabase advisors against the hosted
-- project after migrations 1-11 were applied. No data, grant or policy changes.
--
--   1. Covering indexes for the 14 foreign keys that had none (performance lint 0001).
--      Three of them are composite foreign keys; for those the existing single-column
--      index is replaced by a composite index with the SAME leading column, so every
--      lookup the old index served is still served by the new one.
--      A partial index (... where col is not null) covers a nullable foreign key: the
--      constraint check "where col = $1" can only match non-null rows, so the planner can
--      use it, and it stays tiny because most audit columns are empty.
--   2. pg_cron writes one row per run into cron.job_run_details and never prunes it.
--      The reservation-release job runs every minute (about 525,000 rows a year) and the
--      free database is 500 MB, so a daily job deletes run history older than 7 days.
--      Skipped where pg_cron is not installed (bare local Postgres).
--   3. Table comments on the two deny-all tables, so the Supabase dashboard explains why
--      they show "RLS enabled, no policy" (security lint 0008, INFO, by design).
-- =============================================================================

-- ------------------------------------------------------- 1. foreign-key indexes
-- composite foreign keys (index columns in the same order as the constraint)
drop index public.products_batch_idx;
create index products_batch_species_idx on public.products (batch_id, meat_type_id);

drop index public.order_items_product_idx;
create index order_items_product_batch_idx on public.order_items (product_id, batch_id, meat_type_id);

drop index public.stock_movements_product_idx;
create index stock_movements_product_batch_idx on public.stock_movements (product_id, batch_id);

-- single-column foreign keys (partial where the column is nullable)
create index app_settings_updated_by_idx        on public.app_settings      (updated_by)   where updated_by is not null;
create index gate_devices_registered_by_idx     on public.gate_devices      (registered_by);
create index gate_devices_revoked_by_idx        on public.gate_devices      (revoked_by)   where revoked_by is not null;
create index gate_logs_order_idx                on public.gate_logs         (order_id)     where order_id is not null;
create index payments_created_by_idx            on public.payments          (created_by)   where created_by is not null;
create index payments_verified_by_idx           on public.payments          (verified_by)  where verified_by is not null;
create index pending_approvals_approved_by_idx  on public.pending_approvals (approved_by)  where approved_by is not null;
create index pending_approvals_requested_by_idx on public.pending_approvals (requested_by);
create index slaughter_batches_created_by_idx   on public.slaughter_batches (created_by);
create index stock_movements_actor_idx          on public.stock_movements   (actor_id)     where actor_id is not null;
create index stock_movements_approved_by_idx    on public.stock_movements   (approved_by)  where approved_by is not null;

-- ------------------------------------------------------- 2. pg_cron run-history retention
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule(
      'humura-prune-cron-history',
      '17 3 * * *',
      $job$delete from cron.job_run_details where end_time < now() - interval '7 days'$job$);
  else
    raise notice 'pg_cron is not installed here; no run history to prune';
  end if;
end
$$;

-- ------------------------------------------------------- 3. why two tables have no policy
comment on table public.counters is
  'Per-year running counters used to mint human-readable numbers. Deny-all on purpose: RLS is enabled with no policy and no API-role grants; only SECURITY DEFINER functions owned by postgres read or write it.';
comment on table public.order_pin_secrets is
  'Salted bcrypt hashes of delivery PINs. Deny-all on purpose: RLS is enabled with no policy and no API-role grants (service_role included); only the SECURITY DEFINER PIN functions touch it.';
