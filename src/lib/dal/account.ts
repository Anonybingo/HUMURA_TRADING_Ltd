import 'server-only';
import { fromDbError } from '@/lib/api/errors';
import { buildPayload } from '@/lib/pass';
import { BUYER_TIERS, type BuyerTier } from '@/lib/schemas/auth';
import type { OnboardingInput } from '@/lib/schemas/onboarding';
import type { Profile, Session } from './session';

export type Business = {
  entity_type: string;
  legal_name: string | null;
  trading_name: string | null;
  tin_number: string | null;
  rdb_or_rca_cert_path: string | null;
  business_license_path: string | null;
  authorized_rep_name: string | null;
  authorized_rep_title: string | null;
  secondary_phone: string | null;
  billing_email: string | null;
  district: string | null;
  sector: string | null;
  cell: string | null;
  address_landmark: string | null;
  operating_hours: string | null;
  cold_storage_type: string | null;
  transport_type: string | null;
  vehicle_plates: string[];
  preferred_zone_id: string | null;
  delivery_window_pref: string | null;
  estimated_weekly_kg: number | null;
  preferred_meat_type_ids: string[];
  handling_pref: string;
};

const BUSINESS_COLUMNS =
  'entity_type, legal_name, trading_name, tin_number, rdb_or_rca_cert_path, business_license_path, authorized_rep_name, authorized_rep_title, secondary_phone, billing_email, district, sector, cell, address_landmark, operating_hours, cold_storage_type, transport_type, vehicle_plates, preferred_zone_id, delivery_window_pref, estimated_weekly_kg, preferred_meat_type_ids, handling_pref';

export async function getBusiness(
  session: Session,
  profileId = session.profile.id,
): Promise<Business | null> {
  const { data, error } = await session.supabase
    .from('business_profiles')
    .select(BUSINESS_COLUMNS)
    .eq('profile_id', profileId)
    .maybeSingle<Business>();
  if (error) throw fromDbError(error);
  return data;
}

export const displayName = (profile: Profile, business: Business | null) =>
  business?.trading_name ?? business?.legal_name ?? profile.full_name ?? '';

export type Pass = {
  customerCode: string;
  /** The signed QR text. */
  payload: string;
  name: string;
  contactName: string | null;
  tier: BuyerTier;
  approvedAt: string | null;
  hasPhoto: boolean;
};

/** The Digital Factory Pass, only for approved client accounts. */
export function passOf(profile: Profile, business: Business | null): Pass | null {
  if (profile.role !== 'client' || profile.account_status !== 'approved') return null;
  const {
    customer_code: code,
    qr_key_id: kid,
    qr_signature: signature,
    buyer_tier: tier,
  } = profile;
  if (!code || !kid || !signature || !tier) return null;
  return {
    customerCode: code,
    payload: buildPayload({ kid, code, signature }),
    name: displayName(profile, business),
    contactName: profile.full_name,
    tier,
    approvedAt: profile.approved_at,
    hasPhoto: Boolean(profile.avatar_url),
  };
}

export type Choice = { id: string; name_en: string; name_fr: string; name_rw: string };

export async function getOnboardingOptions(session: Session) {
  const [zones, meats] = await Promise.all([
    session.supabase
      .from('delivery_zones')
      .select('id, name_en, name_fr, name_rw, is_pickup')
      .eq('is_active', true)
      .order('name_en'),
    session.supabase
      .from('meat_types')
      .select('id, name_en, name_fr, name_rw')
      .eq('is_active', true)
      .order('sort_order'),
  ]);
  if (zones.error) throw fromDbError(zones.error);
  if (meats.error) throw fromDbError(meats.error);
  return {
    zones: zones.data as (Choice & { is_pickup: boolean })[],
    meats: meats.data as Choice[],
  };
}

const isTier = (value: unknown): value is BuyerTier => BUYER_TIERS.includes(value as BuyerTier);

/** Form values for a new, resumed or re-opened application. */
export function onboardingDefaults(session: Session, business: Business | null): OnboardingInput {
  const p = session.profile;
  // Chosen on the sign-up screen: only starting values, never trusted for anything.
  const hinted: unknown = session.user.user_metadata?.buyer_tier;
  const hintedName: unknown = session.user.user_metadata?.business_name;
  return {
    buyer_tier: p.requested_buyer_tier ?? (isTier(hinted) ? hinted : 'retail'),
    full_name: p.full_name ?? '',
    phone: p.phone ?? '',
    contact_email: p.email ?? '',
    preferred_locale: p.preferred_locale,
    avatar_path: p.avatar_url ?? '',
    trading_name:
      business?.trading_name ?? (typeof hintedName === 'string' ? hintedName.slice(0, 160) : ''),
    legal_name: business?.legal_name ?? '',
    entity_type:
      business && ['company_ltd', 'cooperative', 'sole_trader'].includes(business.entity_type)
        ? (business.entity_type as 'company_ltd')
        : '',
    tin_number: business?.tin_number ?? '',
    rdb_or_rca_cert_path: business?.rdb_or_rca_cert_path ?? '',
    business_license_path: business?.business_license_path ?? '',
    authorized_rep_name: business?.authorized_rep_name ?? '',
    authorized_rep_title: business?.authorized_rep_title ?? '',
    district: business?.district ?? '',
    sector: business?.sector ?? '',
    cell: business?.cell ?? '',
    address_landmark: business?.address_landmark ?? '',
    operating_hours: business?.operating_hours ?? '',
    cold_storage_type: (business?.cold_storage_type ?? '') as '',
    transport_type: (business?.transport_type ?? '') as '',
    vehicle_plates: business?.vehicle_plates.join(', ') ?? '',
    preferred_zone_id: business?.preferred_zone_id ?? '',
    delivery_window_pref: business?.delivery_window_pref ?? '',
    estimated_weekly_kg: business?.estimated_weekly_kg ?? '',
    preferred_meat_type_ids: business?.preferred_meat_type_ids ?? [],
    handling_pref: (business?.handling_pref ?? 'any') as 'any',
    secondary_phone: business?.secondary_phone ?? '',
    billing_email: business?.billing_email ?? '',
    consent: false,
  };
}
