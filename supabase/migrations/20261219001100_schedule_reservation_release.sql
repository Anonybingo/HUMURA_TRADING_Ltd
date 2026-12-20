-- =============================================================================
-- 20261219001100_schedule_reservation_release.sql
-- Releases expired stock holds every minute with pg_cron when the extension is
-- available (hosted Supabase: yes). Where it is not (e.g. a bare local Postgres),
-- call POST /api/v1/internal/release-reservations from a Vercel Cron instead
-- (Phase 5) - both paths run the same SQL function.
-- =============================================================================
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule(
      'humura-release-expired-reservations',
      '* * * * *',
      $job$select public._release_expired_reservations_core(500)$job$);
  else
    raise notice 'pg_cron is not available here; schedule release_expired_reservations() externally';
  end if;
end
$$;
