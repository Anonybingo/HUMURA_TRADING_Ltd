-- 60_rpc_authorization_matrix.sql
-- Defense in depth for the RPC surface. Every SECURITY DEFINER function that the API role
-- `authenticated` can execute (the advisor's lint 0029 list) must refuse a signed-in user who
-- has no staff role and no approved client account, BEFORE it looks at any argument.
-- Each function is called with NULL for every argument as two different non-approved users.
-- This catches a future RPC that forgets its authorization gate, which no per-feature test would.
begin;
select plan(4);
select tests.fixture();

-- SQLSTATE and message prefix of whatever a statement raises, or 'ok' when it succeeds.
create or replace function tests.err_probe(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return 'ok';
exception when others then
  return sqlstate || ':' || left(sqlerrm, 24);
end $$;

-- "signature => outcome" for every exposed RPC that did NOT stop the caller at its authorization gate.
-- The four allow-listed functions are meant for any signed-in user (own role/status, public preview,
-- onboarding submit) and are covered by their own tests.
create or replace function tests.unguarded_rpcs() returns text[] language sql volatile as $$
  select coalesce(array_agg(x.sig || ' => ' || x.outcome order by x.sig), '{}'::text[])
    from (select p.oid::regprocedure::text as sig,
                 tests.err_probe(format('select public.%I(%s)', p.proname,
                   coalesce((select string_agg('null::' || t::text, ', ' order by o)
                               from unnest(p.proargtypes::regtype[]) with ordinality as u(t, o)), ''))) as outcome
            from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prosecdef
             and has_function_privilege('authenticated', p.oid, 'EXECUTE')
             and p.proname <> all (array['submit_client_onboarding', 'current_staff_role',
                                         'is_approved_client', 'get_public_catalog_preview'])) x
   where x.outcome !~ '^(42501|28000):HM_'
$$;
grant execute on function tests.err_probe(text), tests.unguarded_rpcs() to anon, authenticated, service_role;

-- 1-2: two kinds of signed-in user without a role or an approved account
select tests.authenticate_as('incomplete');
select is(tests.unguarded_rpcs(), '{}'::text[],
  'a signed-in user who has not finished onboarding is stopped at the gate of every RPC');

select tests.authenticate_as('pending');
select is(tests.unguarded_rpcs(), '{}'::text[],
  'a client awaiting approval is stopped at the gate of every RPC');
select tests.clear_authentication();

-- 3: the probe cannot pass vacuously
select cmp_ok((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                where n.nspname = 'public' and p.prosecdef and has_function_privilege('authenticated', p.oid, 'EXECUTE')),
              '>=', 20, 'the matrix sees every SECURITY DEFINER RPC that authenticated can execute (23 today)');

-- 4: positive control - an RPC without a gate must be flagged by the probe
create function public.zz_matrix_canary() returns integer language sql security definer set search_path = '' as $$ select 1 $$;
grant execute on function public.zz_matrix_canary() to authenticated;
select tests.authenticate_as('incomplete');
select ok(exists (select 1 from unnest(tests.unguarded_rpcs()) u where u like '%zz_matrix_canary%'),
  'positive control: an RPC with no authorization gate is flagged by the probe');
select tests.clear_authentication();
drop function public.zz_matrix_canary();

select * from finish();
rollback;
