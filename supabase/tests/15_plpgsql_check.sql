-- 15_plpgsql_check.sql
-- Static analysis of every PL/pgSQL function and trigger function in `public`.
-- PL/pgSQL bodies are only compiled when first executed, so a wrong column count, a misspelt
-- column or a text-vs-enum assignment in a rarely used branch survives `supabase db push`.
-- plpgsql_check compiles and analyses every statement up front, including branches no test reaches.
--
-- This file prints TAP by hand instead of calling pgTAP: once plpgsql_check has run, its executor
-- hooks (pldbgapi2) conflict with pgTAP's own PL/pgSQL helpers in the same session.
begin;

-- canary: a deliberately broken function must be flagged, otherwise a clean result proves nothing
create function pg_temp.canary() returns void language plpgsql as $$
begin
  insert into public.payments (order_id, provider) values (gen_random_uuid());
end $$;

create temp table pc_canary as
select c.level, c.message from extensions.plpgsql_check_function_tb('pg_temp.canary()'::regprocedure) c;

create temp table pc_functions as
select p.oid::regprocedure::text as fn, c.lineno, c.level, c.message
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace and n.nspname = 'public'
 cross join lateral extensions.plpgsql_check_function_tb(p.oid::regprocedure) c
 where p.prolang = (select oid from pg_language where lanname = 'plpgsql')
   and p.prorettype <> 'trigger'::regtype;

create temp table pc_triggers as
select p.oid::regprocedure::text as fn, c.lineno, c.level, c.message
  from pg_trigger t
  join pg_proc p on p.oid = t.tgfoid
  join pg_namespace n on n.oid = p.pronamespace and n.nspname = 'public'
 cross join lateral extensions.plpgsql_check_function_tb(p.oid::regprocedure, t.tgrelid) c
 where not t.tgisinternal
   and p.prolang = (select oid from pg_language where lanname = 'plpgsql');

select '1..4';
select (case when exists (select 1 from pg_extension where extname = 'plpgsql_check') then 'ok' else 'not ok' end)
       || ' 1 - plpgsql_check is installed';
select (case when (select count(*) from pc_canary where level = 'error') > 0 then 'ok' else 'not ok' end)
       || ' 2 - the analyser flags a known-bad function (canary)';
select (case when (select count(*) from pc_functions where level = 'error') = 0 then 'ok' else 'not ok' end)
       || ' 3 - no analysis errors in any public PL/pgSQL function';
select '# ' || fn || ' line ' || coalesce(lineno::text, '?') || ': ' || message from pc_functions where level = 'error';
select (case when (select count(*) from pc_triggers where level = 'error') = 0 then 'ok' else 'not ok' end)
       || ' 4 - no analysis errors in any public trigger function';
select '# ' || fn || ' line ' || coalesce(lineno::text, '?') || ': ' || message from pc_triggers where level = 'error';

rollback;
