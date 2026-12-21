-- =============================================================================
-- 20261219000200_identity_access.sql
-- profiles, business_profiles, gate_devices, app_settings, role helpers, the
-- auth.users triggers, column-level grants and RLS (incl. staff aal2 policies).
-- Authorization lives ONLY in these server-managed tables, never in user_metadata.
-- =============================================================================

-- ------------------------------------------------------------- pure helpers
create function public._normalize_auth_phone(p text)
returns text
language sql immutable parallel safe
set search_path = ''
as $$
  select case
    when p is null or btrim(p) = '' then null
    when btrim(p) ~ '^\+[1-9][0-9]{7,14}$' then btrim(p)
    when btrim(p) ~ '^[1-9][0-9]{7,14}$' then '+' || btrim(p)
    else null
  end
$$;

create function public.is_valid_plate_list(p text[])
returns boolean
language sql immutable parallel safe
set search_path = ''
as $$
  select coalesce(
    cardinality(p) <= 10
    and not exists (select 1 from unnest(p) as x where x !~ '^[A-Z0-9][A-Z0-9 -]{1,10}[A-Z0-9]$'),
    true)
$$;

-- ------------------------------------------------------------------ profiles
create table public.profiles (
  id                      uuid primary key references auth.users (id) on delete cascade,
  role                    public.app_role not null default 'client',
  full_name               text check (full_name is null or char_length(full_name) between 1 and 120),
  phone                   text check (phone is null or phone ~ '^\+[1-9][0-9]{7,14}$'),
  email                   text check (email is null or char_length(email) <= 254),
  buyer_tier              public.buyer_tier,
  requested_buyer_tier    public.buyer_tier,
  avatar_url              text,
  preferred_locale        text not null default 'en' check (preferred_locale in ('en', 'rw', 'fr')),
  account_status          public.account_status not null default 'incomplete_profile',
  customer_code           text unique,
  qr_key_id               text,
  qr_signature            text,
  approved_by             uuid references public.profiles (id),
  approved_at             timestamptz,
  rejection_reason        text check (rejection_reason is null or char_length(rejection_reason) <= 500),
  onboarding_completed_at timestamptz,
  consent_privacy_at      timestamptz,
  consent_privacy_version text check (consent_privacy_version is null or char_length(consent_privacy_version) <= 40),
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),

  constraint profiles_avatar_path check (
    avatar_url is null
    or avatar_url ~ ('^' || id::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.webp$')),
  constraint profiles_customer_code_format check (
    customer_code is null
    or customer_code ~ '^HMR-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{4}-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{2}$'),
  constraint profiles_qr_key_id_format check (qr_key_id is null or qr_key_id ~ '^[A-Za-z0-9_-]{1,32}$'),
  constraint profiles_qr_signature_format check (qr_signature is null or qr_signature ~ '^[A-Za-z0-9_-]{43,128}$'),
  constraint profiles_staff_has_no_client_identity check (
    role = 'client' or (customer_code is null and qr_signature is null)),
  constraint profiles_approved_client_complete check (
    role <> 'client' or account_status <> 'approved'
    or (customer_code is not null and qr_key_id is not null and qr_signature is not null
        and buyer_tier is not null and approved_at is not null)),
  constraint profiles_submitted_client_complete check (
    role <> 'client' or account_status = 'incomplete_profile'
    or (requested_buyer_tier is not null and consent_privacy_at is not null
        and consent_privacy_version is not null and onboarding_completed_at is not null))
);

comment on column public.profiles.avatar_url is
  'Object path inside the PRIVATE avatars bucket (<uid>/<uuid>.webp). Never a third-party URL; signed URLs are minted server-side.';
comment on column public.profiles.buyer_tier is
  'EFFECTIVE tier used for pricing. NULL until an admin approves. requested_buyer_tier is what the applicant asked for.';

create index profiles_staff_role_idx on public.profiles (role) where role <> 'client';
create index profiles_status_idx on public.profiles (account_status);
create index profiles_approved_by_idx on public.profiles (approved_by) where approved_by is not null;

-- ---------------------------------------------------------- business_profiles
create table public.business_profiles (
  profile_id              uuid primary key references public.profiles (id) on delete cascade,
  entity_type             public.entity_type not null,
  legal_name              text check (legal_name is null or char_length(legal_name) between 2 and 160),
  trading_name            text check (trading_name is null or char_length(trading_name) between 2 and 160),
  tin_number              text,
  rdb_or_rca_cert_path    text,
  business_license_path   text,
  authorized_rep_name     text check (authorized_rep_name is null or char_length(authorized_rep_name) between 2 and 120),
  authorized_rep_title    text check (authorized_rep_title is null or char_length(authorized_rep_title) <= 80),
  secondary_phone         text check (secondary_phone is null or secondary_phone ~ '^\+[1-9][0-9]{7,14}$'),
  billing_email           text check (billing_email is null
                            or (char_length(billing_email) <= 254
                                and billing_email ~* '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')),
  district                text check (district is null or char_length(district) <= 60),
  sector                  text check (sector is null or char_length(sector) <= 60),
  cell                    text check (cell is null or char_length(cell) <= 60),
  address_landmark        text check (address_landmark is null or char_length(address_landmark) <= 200),
  operating_hours         text check (operating_hours is null or char_length(operating_hours) <= 200),
  cold_storage_type       public.cold_storage_type,
  transport_type          public.transport_type,
  vehicle_plates          text[] not null default '{}' check (public.is_valid_plate_list(vehicle_plates)),
  preferred_zone_id       uuid,   -- FK to delivery_zones is added in the catalog migration
  delivery_window_pref    text check (delivery_window_pref is null or char_length(delivery_window_pref) <= 120),
  estimated_weekly_kg     numeric(10, 2) check (estimated_weekly_kg is null
                            or (estimated_weekly_kg >= 0 and estimated_weekly_kg <= 1000000)),
  preferred_meat_type_ids uuid[] not null default '{}' check (cardinality(preferred_meat_type_ids) <= 20),
  handling_pref           public.handling_pref not null default 'any',
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now(),

  constraint business_profiles_tin_format check (
    tin_number is null
    or (tin_number ~ '^\d{9}$' and tin_number not in ('000000000', '999999999'))),
  constraint business_profiles_cert_path check (
    rdb_or_rca_cert_path is null
    or rdb_or_rca_cert_path ~ ('^' || profile_id::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|jpg|png)$')),
  constraint business_profiles_license_path check (
    business_license_path is null
    or business_license_path ~ ('^' || profile_id::text || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(pdf|jpg|png)$'))
);

comment on table public.business_profiles is
  'Sensitive KYC data (TIN, certificates). Visible only to the owner, super_admin and finance_officer; never part of gate DTOs.';

-- --------------------------------------------------------------- gate_devices
create table public.gate_devices (
  id                      uuid primary key default gen_random_uuid(),
  device_label            text not null check (char_length(device_label) between 2 and 80),
  device_fingerprint_hash text not null unique check (device_fingerprint_hash ~ '^[0-9a-f]{64}$'),
  status                  public.gate_device_status not null default 'active',
  registered_by           uuid not null references public.profiles (id),
  last_sync_at            timestamptz,
  revoked_at              timestamptz,
  revoked_by              uuid references public.profiles (id),
  created_at              timestamptz not null default now(),
  constraint gate_devices_revocation_consistent check ((status = 'revoked') = (revoked_at is not null))
);

comment on column public.gate_devices.device_fingerprint_hash is
  'SHA-256 (hex) of the one-time enrolment token shown once to the admin. The token itself is never stored.';

create index gate_devices_status_idx on public.gate_devices (status);

-- ---------------------------------------------------------------- app_settings
create table public.app_settings (
  key         text primary key check (key ~ '^[a-z0-9_.]{3,64}$'),
  value       jsonb not null,
  description text,
  updated_by  uuid references public.profiles (id),
  updated_at  timestamptz not null default now()
);

insert into public.app_settings (key, value, description) values
  ('environment',                           '"production"',   'Fail-closed default. supabase/seed.sql (demo data) refuses to run unless this is "development"; only scripts/db/seed-local.sh sets that, and only on a local database.'),
  ('reservation.online_hold_minutes',       '20',             'Stock hold for online (IremboPay) checkouts.'),
  ('reservation.manual_transfer_hold_hours','24',             'Stock hold for offline bank-transfer orders (wholesale/hospitality only).'),
  ('reservation.payment_grace_minutes',     '10',             'Extra minutes before expiry if a payment prompt is still pending.'),
  ('four_eyes.manual_payment_rwf',          '500000',         'Manual bank-transfer verification at or above this amount needs a second approver.'),
  ('four_eyes.refund_rwf',                  '200000',         'Refunds at or above this amount need a second approver.'),
  ('four_eyes.stock_adjust_kg',             '25',             'Spoilage/manual stock adjustments at or above this many kg need a second approver.'),
  ('delivery_pin.max_attempts',             '5',              'Wrong delivery/pickup PIN attempts before the PIN locks.'),
  ('gate.cache_max_age_hours',              '24',             'Offline gate cache older than this shows a stale warning.'),
  ('gate.invalid_burst_limit_per_minute',   '20',             'Invalid code lookups per gate device per minute before throttling.'),
  ('segregation.mixed_cart_policy',         '"flag"',         '"flag" = require separate sealed crates; "block" = refuse mixed halal/non-halal carts.'),
  ('privacy.notice_version',                '"2026-12-v1"',   'Current Privacy Notice version applicants must accept (Law N° 058/2021).'),
  ('auth.allowed_phone_prefixes',           '["+250"]',       'Country codes allowed for SMS OTP (SMS-pumping defence).');

-- ----------------------------------------------------------- role helper fns
-- Effective staff role of the caller, read from the database on every statement so a
-- suspended or demoted staff member loses access immediately. NULL for clients,
-- anonymous callers and non-approved staff.
create function public.current_staff_role()
returns public.app_role
language sql stable security definer
set search_path = ''
as $$
  select p.role
  from public.profiles p
  where p.id = (select auth.uid())
    and p.role <> 'client'
    and p.account_status = 'approved'
$$;

create function public.has_any_role(p_roles public.app_role[])
returns boolean
language sql stable
set search_path = ''
as $$
  select coalesce((select public.current_staff_role()) = any (p_roles), false)
$$;

create function public.is_aal2()
returns boolean
language sql stable
set search_path = ''
as $$
  select coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2'
$$;

create function public.is_approved_client()
returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'client' and p.account_status = 'approved'
  )
$$;

grant execute on function
  public.current_staff_role(),
  public.has_any_role(public.app_role[]),
  public.is_aal2(),
  public.is_approved_client()
to authenticated;

-- ------------------------------------------------------------------- triggers
create function public.tg_profiles_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Defence in depth on top of column-level grants: user-facing roles may only
  -- ever change full_name, preferred_locale and avatar_url.
  if current_user in ('anon', 'authenticated') then
    if (new.id, new.role, new.phone, new.email, new.buyer_tier, new.requested_buyer_tier,
        new.account_status, new.customer_code, new.qr_key_id, new.qr_signature, new.approved_by,
        new.approved_at, new.rejection_reason, new.onboarding_completed_at,
        new.consent_privacy_at, new.consent_privacy_version, new.created_at)
       is distinct from
       (old.id, old.role, old.phone, old.email, old.buyer_tier, old.requested_buyer_tier,
        old.account_status, old.customer_code, old.qr_key_id, old.qr_signature, old.approved_by,
        old.approved_at, old.rejection_reason, old.onboarding_completed_at,
        old.consent_privacy_at, old.consent_privacy_version, old.created_at)
    then
      raise exception 'profiles: privileged columns are managed by the server'
        using errcode = '42501';
    end if;
  end if;
  return new;
end
$$;

create trigger profiles_00_guard before update on public.profiles
  for each row execute function public.tg_profiles_guard();
create trigger profiles_10_updated_at before update on public.profiles
  for each row execute function public.tg_set_updated_at();
create trigger business_profiles_10_updated_at before update on public.business_profiles
  for each row execute function public.tg_set_updated_at();

-- New auth user -> locked profile. role/tier/status are NEVER read from user metadata.
create function public.handle_new_auth_user()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  v_name text;
begin
  v_name := nullif(btrim(regexp_replace(
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', ''),
    '[[:cntrl:]]', '', 'g')), '');
  insert into public.profiles (id, email, phone, full_name)
  values (
    new.id,
    nullif(lower(btrim(new.email)), ''),
    public._normalize_auth_phone(new.phone),
    left(v_name, 120)
  )
  on conflict (id) do nothing;
  return new;
end
$$;

-- Verified contact details are mirrored from auth.users; clients cannot write them.
create function public.sync_auth_contact()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  update public.profiles
     set email = nullif(lower(btrim(new.email)), ''),
         phone = public._normalize_auth_phone(new.phone)
   where id = new.id
     and (email is distinct from nullif(lower(btrim(new.email)), '')
          or phone is distinct from public._normalize_auth_phone(new.phone));
  return new;
end
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_auth_user();
create trigger on_auth_user_contact_changed after update of email, phone on auth.users
  for each row execute function public.sync_auth_contact();

-- ------------------------------------------------------------- grants and RLS
alter table public.profiles          enable row level security;
alter table public.business_profiles enable row level security;
alter table public.gate_devices      enable row level security;
alter table public.app_settings      enable row level security;

revoke all on table public.profiles, public.business_profiles, public.gate_devices, public.app_settings
  from public, anon, authenticated;

grant select on public.profiles to authenticated;
grant update (full_name, preferred_locale, avatar_url) on public.profiles to authenticated;

grant select on public.business_profiles to authenticated;

grant select (id, device_label, status, registered_by, last_sync_at, revoked_at, revoked_by, created_at)
  on public.gate_devices to authenticated;

grant select on public.app_settings to authenticated;
grant update (value) on public.app_settings to authenticated;

-- profiles
create policy profiles_select_own on public.profiles for select to authenticated
  using (id = (select auth.uid()));
create policy profiles_select_staff on public.profiles for select to authenticated
  using ((select public.has_any_role(array['super_admin', 'factory_manager', 'finance_officer', 'dispatcher']::public.app_role[])));
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));
-- Staff must have completed TOTP (aal2) for anything beyond reading their own row.
create policy profiles_staff_requires_aal2 on public.profiles as restrictive for all to authenticated
  using (id = (select auth.uid())
         or (select public.current_staff_role()) is null
         or (select public.is_aal2()));

-- business_profiles (KYC)
create policy business_profiles_select_own on public.business_profiles for select to authenticated
  using (profile_id = (select auth.uid()));
create policy business_profiles_select_staff on public.business_profiles for select to authenticated
  using ((select public.has_any_role(array['super_admin', 'finance_officer']::public.app_role[])));
create policy business_profiles_staff_requires_aal2 on public.business_profiles as restrictive for all to authenticated
  using ((select public.current_staff_role()) is null or (select public.is_aal2()));

-- gate_devices
create policy gate_devices_select_admin on public.gate_devices for select to authenticated
  using ((select public.has_any_role(array['super_admin']::public.app_role[])));
create policy gate_devices_staff_requires_aal2 on public.gate_devices as restrictive for all to authenticated
  using ((select public.current_staff_role()) is null or (select public.is_aal2()));

-- app_settings
create policy app_settings_select_staff on public.app_settings for select to authenticated
  using ((select public.current_staff_role()) is not null);
create policy app_settings_update_admin on public.app_settings for update to authenticated
  using ((select public.has_any_role(array['super_admin']::public.app_role[])))
  with check ((select public.has_any_role(array['super_admin']::public.app_role[])));
create policy app_settings_staff_requires_aal2 on public.app_settings as restrictive for all to authenticated
  using ((select public.current_staff_role()) is null or (select public.is_aal2()));
