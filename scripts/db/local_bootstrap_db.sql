-- =============================================================================
-- LOCAL VERIFICATION ONLY  (never a migration, never applied to Supabase)
-- Step 2 of 2: database-level emulation of the Supabase pieces our migrations
-- depend on. Run as a superuser inside the (empty) target database, which must
-- be owned by the non-superuser role `postgres`.
-- =============================================================================

-- ---------------------------------------------------------------- extensions
create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;
create extension if not exists pgtap    with schema extensions;
-- static analysis of every PL/pgSQL body (hosted Supabase ships the same extension)
create extension if not exists plpgsql_check with schema extensions;
grant usage on schema extensions to anon, authenticated, service_role, postgres;

do $$
begin
  -- Supabase's default search_path for every role is: "$user", public, extensions
  execute format('alter database %I set search_path = "$user", public, extensions', current_database());
end
$$;

-- --------------------------------------------------------------- public schema
grant usage on schema public to postgres, anon, authenticated, service_role;

-- Supabase pre-grants EVERYTHING on future public objects to the API roles.
-- Reproduce it so our REVOKE / closed-default migrations are genuinely exercised.
alter default privileges for role postgres in schema public
  grant all on tables to postgres, anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  grant all on functions to postgres, anon, authenticated, service_role;
alter default privileges for role postgres in schema public
  grant all on sequences to postgres, anon, authenticated, service_role;

-- ---------------------------------------------------------------------- auth
create schema if not exists auth authorization supabase_auth_admin;
grant usage on schema auth to anon, authenticated, service_role, postgres, supabase_auth_admin;

create table auth.users (
  instance_id          uuid,
  id                   uuid primary key default gen_random_uuid(),
  aud                  varchar(255),
  role                 varchar(255),
  email                varchar(255) unique,
  encrypted_password   varchar(255),
  email_confirmed_at   timestamptz,
  invited_at           timestamptz,
  phone                text unique default null,
  phone_confirmed_at   timestamptz,
  raw_app_meta_data    jsonb,
  raw_user_meta_data   jsonb,
  is_super_admin       boolean,
  created_at           timestamptz,
  updated_at           timestamptz,
  last_sign_in_at      timestamptz,
  banned_until         timestamptz,
  deleted_at           timestamptz,
  is_anonymous         boolean not null default false,
  is_sso_user          boolean not null default false,
  -- token columns exist (nullable, no default) on the real GoTrue table; seeds must set them to ''
  confirmation_token         varchar(255),
  recovery_token             varchar(255),
  email_change_token_new     varchar(255),
  email_change               varchar(255),
  email_change_token_current varchar(255) default '',
  phone_change               text default '',
  phone_change_token         varchar(255) default '',
  reauthentication_token     varchar(255) default ''
);

create table auth.identities (
  provider_id      text not null,
  user_id          uuid not null references auth.users (id) on delete cascade,
  identity_data    jsonb not null,
  provider         text not null,
  last_sign_in_at  timestamptz,
  created_at       timestamptz,
  updated_at       timestamptz,
  email            text generated always as (lower(identity_data ->> 'email')) stored,
  id               uuid not null default gen_random_uuid() primary key,
  unique (provider_id, provider)
);

-- Same bodies as the functions GoTrue installs.
create or replace function auth.uid() returns uuid
language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.sub', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')
  )::uuid
$$;

create or replace function auth.role() returns text
language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role')
  )::text
$$;

create or replace function auth.email() returns text
language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim.email', true), ''),
    (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'email')
  )::text
$$;

create or replace function auth.jwt() returns jsonb
language sql stable as $$
  select coalesce(
    nullif(current_setting('request.jwt.claim', true), ''),
    nullif(current_setting('request.jwt.claims', true), '')
  )::jsonb
$$;

alter table auth.users      owner to supabase_auth_admin;
alter table auth.identities owner to supabase_auth_admin;
alter function auth.uid()   owner to supabase_auth_admin;
alter function auth.role()  owner to supabase_auth_admin;
alter function auth.email() owner to supabase_auth_admin;
alter function auth.jwt()   owner to supabase_auth_admin;

grant execute on function auth.uid(), auth.role(), auth.email(), auth.jwt()
  to anon, authenticated, service_role, postgres;
grant all on auth.users, auth.identities to postgres, service_role;

-- ------------------------------------------------------------------- storage
create schema if not exists storage authorization supabase_storage_admin;
grant usage on schema storage to anon, authenticated, service_role, postgres;

create table storage.buckets (
  id                 text primary key,
  name               text not null unique,
  owner              uuid,
  created_at         timestamptz default now(),
  updated_at         timestamptz default now(),
  public             boolean default false,
  avif_autodetection boolean default false,
  file_size_limit    bigint,
  allowed_mime_types text[],
  owner_id           text
);

create table storage.objects (
  id               uuid primary key default gen_random_uuid(),
  bucket_id        text references storage.buckets (id),
  name             text,
  owner            uuid,
  created_at       timestamptz default now(),
  updated_at       timestamptz default now(),
  last_accessed_at timestamptz default now(),
  metadata         jsonb,
  path_tokens      text[] generated always as (string_to_array(name, '/')) stored,
  version          text,
  owner_id         text,
  user_metadata    jsonb
);
create unique index bucketid_objname on storage.objects (bucket_id, name);

create or replace function storage.foldername(name text) returns text[]
language plpgsql as $$
declare _parts text[];
begin
  select string_to_array(name, '/') into _parts;
  return _parts[1:array_length(_parts, 1) - 1];
end
$$;

alter table storage.buckets enable row level security;
alter table storage.objects enable row level security;
alter table storage.buckets owner to supabase_storage_admin;
alter table storage.objects owner to supabase_storage_admin;
alter function storage.foldername(text) owner to supabase_storage_admin;
grant all on storage.buckets, storage.objects to anon, authenticated, service_role, postgres;

-- ------------------------------------------------------------------ realtime
create publication supabase_realtime;
alter publication supabase_realtime owner to postgres;  -- on hosted Supabase `postgres` can add tables
