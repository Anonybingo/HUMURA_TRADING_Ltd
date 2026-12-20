-- =============================================================================
-- LOCAL VERIFICATION ONLY  (never a migration, never applied to Supabase)
-- Step 1 of 2: cluster-level roles, mirroring a hosted Supabase project.
-- Run as a Postgres superuser while connected to the `postgres` maintenance DB.
--
-- Fidelity note: on Supabase the owner role `postgres` is NOT a superuser. We
-- reproduce that here so "must be owner" / "permission denied" mistakes in the
-- migrations show up locally instead of in production.
-- =============================================================================
do $$
begin
  if not exists (select from pg_roles where rolname = 'anon') then
    create role anon nologin noinherit;
  end if;
  if not exists (select from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin noinherit;
  end if;
  if not exists (select from pg_roles where rolname = 'service_role') then
    create role service_role nologin noinherit bypassrls;
  end if;
  if not exists (select from pg_roles where rolname = 'authenticator') then
    create role authenticator noinherit login password 'authenticator';
  end if;
  if not exists (select from pg_roles where rolname = 'supabase_auth_admin') then
    create role supabase_auth_admin noinherit createrole login password 'auth-admin';
  end if;
  if not exists (select from pg_roles where rolname = 'supabase_storage_admin') then
    create role supabase_storage_admin noinherit createrole login password 'storage-admin';
  end if;
  if not exists (select from pg_roles where rolname = 'postgres') then
    create role postgres login createrole createdb replication bypassrls password 'postgres';
  end if;
end
$$;

grant anon, authenticated, service_role to authenticator;
grant anon, authenticated, service_role, supabase_auth_admin, supabase_storage_admin to postgres;
