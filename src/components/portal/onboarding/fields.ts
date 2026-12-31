import type { BuyerTier } from '@/lib/schemas/auth';
import type { OnboardingInput } from '@/lib/schemas/onboarding';

export type Field = keyof OnboardingInput;

/** Business questions that do not apply to a buyer type. Their values are sent empty. */
export const HIDDEN: Record<BuyerTier, readonly Field[]> = {
  retail: [
    'legal_name',
    'entity_type',
    'rdb_or_rca_cert_path',
    'authorized_rep_name',
    'authorized_rep_title',
    'secondary_phone',
    'billing_email',
    'transport_type',
    'vehicle_plates',
    'delivery_window_pref',
  ],
  wholesale: ['cold_storage_type', 'delivery_window_pref'],
  hospitality: [
    'legal_name',
    'entity_type',
    'rdb_or_rca_cert_path',
    'cold_storage_type',
    'secondary_phone',
    'billing_email',
    'transport_type',
    'vehicle_plates',
  ],
};

const YOU: readonly Field[] = [
  'full_name',
  'phone',
  'contact_email',
  'preferred_locale',
  'avatar_path',
];

const BUSINESS: readonly Field[] = [
  'trading_name',
  'legal_name',
  'entity_type',
  'tin_number',
  'rdb_or_rca_cert_path',
  'business_license_path',
  'authorized_rep_name',
  'authorized_rep_title',
  'district',
  'sector',
  'cell',
  'address_landmark',
  'operating_hours',
  'cold_storage_type',
  'transport_type',
  'vehicle_plates',
  'preferred_zone_id',
  'delivery_window_pref',
  'estimated_weekly_kg',
  'preferred_meat_type_ids',
  'handling_pref',
  'secondary_phone',
  'billing_email',
];

export const STEP_FIELDS: readonly (readonly Field[])[] = [
  ['buyer_tier'],
  YOU,
  BUSINESS,
  ['consent'],
];

export const stepOf = (field: string) =>
  STEP_FIELDS.findIndex((fields) => fields.includes(field as Field));

/** The values as they are checked and sent: questions the buyer type does not have are left blank. */
export function visibleValues(values: OnboardingInput): OnboardingInput {
  const hidden = HIDDEN[values.buyer_tier] ?? [];
  return { ...values, ...Object.fromEntries(hidden.map((field) => [field, ''])) };
}

/** Never written to browser storage: the TIN and the uploaded documents. */
const PRIVATE: readonly Field[] = [
  'tin_number',
  'rdb_or_rca_cert_path',
  'business_license_path',
  'consent',
];

type Draft = { step: number; values: Partial<OnboardingInput> };

export function readDraft(key: string): Draft | null {
  try {
    const draft = JSON.parse(window.sessionStorage.getItem(key) ?? 'null') as Draft | null;
    return draft && typeof draft.values === 'object' ? draft : null;
  } catch {
    return null;
  }
}

export function writeDraft(key: string, step: number, values: Partial<OnboardingInput>) {
  const kept = Object.fromEntries(
    Object.entries(values).filter(([field]) => !PRIVATE.includes(field as Field)),
  );
  try {
    window.sessionStorage.setItem(key, JSON.stringify({ step, values: kept } satisfies Draft));
  } catch {
    /* Storage is a convenience only. */
  }
}

export function clearDraft(key: string) {
  try {
    window.sessionStorage.removeItem(key);
  } catch {
    /* Nothing to clear. */
  }
}
