/**
 * Business details, shared by the browser forms, the API routes and (later) the mobile app. The
 * database applies the same rules again (submit_client_onboarding), so these exist to give precise,
 * early field errors. Error messages are keys under the `Errors` namespace.
 */
import { z } from '@/lib/zod';
import { toE164 } from '@/lib/phone';
import { BUYER_TIERS, LOCALES, emailSchema, type BuyerTier } from './auth';

export const ENTITY_TYPES = ['company_ltd', 'cooperative', 'sole_trader'] as const;
export const COLD_STORAGE = ['deep_freezer', 'chiller_fridge', 'same_day_turnover'] as const;
export const TRANSPORT = ['own_refrigerated_truck', 'insulated_van', 'humura_delivery'] as const;
export const HANDLING = ['halal_certified', 'standard_inspected', 'any'] as const;

const text = (max: number) => z.string().trim().max(max).default('');
const choice = <const T extends readonly string[]>(values: T) =>
  z.enum(['', ...values]).default('');
const PLATE = /^[A-Z0-9][A-Z0-9 -]{1,10}[A-Z0-9]$/;

export const splitPlates = (value: string) =>
  value
    .split(/[,;\n]/)
    .map((plate) => plate.trim().toUpperCase())
    .filter(Boolean);

/** Delivery details an approved client may change without a new review. */
const deliveryShape = {
  district: text(60),
  sector: text(60),
  cell: text(60),
  address_landmark: text(200),
  operating_hours: text(200),
  cold_storage_type: choice(COLD_STORAGE),
  transport_type: choice(TRANSPORT),
  vehicle_plates: text(200),
  preferred_zone_id: z.union([z.literal(''), z.uuid()]).default(''),
  delivery_window_pref: text(120),
  estimated_weekly_kg: z.coerce
    .number({ error: 'weeklyKg' })
    .min(1, 'weeklyKg')
    .max(1_000_000, 'weeklyKg'),
  preferred_meat_type_ids: z.array(z.uuid()).max(20).default([]),
  handling_pref: z.enum(HANDLING).default('any'),
  secondary_phone: text(24),
  billing_email: text(254),
};

const identityShape = {
  buyer_tier: z.enum(BUYER_TIERS),
  full_name: z.string().trim().min(2, 'required').max(120),
  phone: text(24),
  contact_email: text(254),
  preferred_locale: z.enum(LOCALES).default('en'),
  avatar_path: text(200),
  trading_name: text(160),
  legal_name: text(160),
  entity_type: choice(ENTITY_TYPES),
  tin_number: text(20),
  rdb_or_rca_cert_path: text(200),
  business_license_path: text(200),
  authorized_rep_name: text(120),
  authorized_rep_title: text(80),
};

type Issue = (field: string, message: string) => void;

function checkDelivery(tier: BuyerTier, v: Record<string, unknown>, add: Issue) {
  const need = (field: string) => {
    if (!v[field]) add(field, 'required');
  };
  need('district');
  need('sector');
  if (tier !== 'hospitality') need('cell');
  if (tier === 'retail') need('cold_storage_type');
  if (tier === 'wholesale') {
    need('secondary_phone');
    need('billing_email');
    need('transport_type');
  }
  if (tier === 'hospitality') need('delivery_window_pref');
  const second = v.secondary_phone as string;
  if (second && !toE164(second)) add('secondary_phone', 'phone');
  const bill = v.billing_email as string;
  if (bill && !emailSchema.safeParse(bill).success) add('billing_email', 'email');
  const plates = splitPlates(v.vehicle_plates as string);
  if (plates.length > 10 || !plates.every((p) => PLATE.test(p))) add('vehicle_plates', 'plates');
}

function checkIdentity(v: Record<string, unknown>, add: Issue) {
  const tier = v.buyer_tier as BuyerTier;
  const need = (field: string) => {
    if (!v[field]) add(field, 'required');
  };
  const tin = v.tin_number as string;
  if (tin && !(/^\d{9}$/.test(tin) && tin !== '000000000' && tin !== '999999999'))
    add('tin_number', 'tin');
  if (tier === 'retail') need('trading_name');
  if (tier === 'wholesale') {
    need('legal_name');
    need('entity_type');
    need('tin_number');
    need('rdb_or_rca_cert_path');
    need('authorized_rep_name');
    need('authorized_rep_title');
  }
  if (tier === 'hospitality') {
    need('trading_name');
    need('tin_number');
    need('business_license_path');
    need('authorized_rep_name');
  }
  for (const field of ['trading_name', 'legal_name']) {
    const value = v[field] as string;
    if (value && value.length < 2) add(field, 'tooShort');
  }
}

const issueAdder =
  (ctx: z.RefinementCtx): Issue =>
  (field, message) =>
    ctx.addIssue({ code: 'custom', path: [field], message });

/** `needsPhone` / `needsEmail`: the account has no verified one yet, so the form must collect it. */
export function onboardingSchema({
  needsPhone,
  needsEmail,
}: {
  needsPhone: boolean;
  needsEmail: boolean;
}) {
  return z
    .object({ ...identityShape, ...deliveryShape, consent: z.boolean() })
    .superRefine((v, ctx) => {
      const add = issueAdder(ctx);
      if (needsPhone && !v.phone) add('phone', 'required');
      if (v.phone && !toE164(v.phone)) add('phone', 'phone');
      if (needsEmail && !v.contact_email) add('contact_email', 'required');
      if (v.contact_email && !emailSchema.safeParse(v.contact_email).success)
        add('contact_email', 'email');
      checkIdentity(v, add);
      checkDelivery(v.buyer_tier, v, add);
      if (!v.consent) add('consent', 'consent');
    });
}

export const deliveryDetailsSchema = (tier: BuyerTier) =>
  z.object(deliveryShape).superRefine((v, ctx) => checkDelivery(tier, v, issueAdder(ctx)));

export type OnboardingInput = z.input<ReturnType<typeof onboardingSchema>>;
export type OnboardingValues = z.output<ReturnType<typeof onboardingSchema>>;
export type DeliveryValues = z.output<ReturnType<typeof deliveryDetailsSchema>>;

const nullable = (value: string) => value || null;

export function toDeliveryPayload(v: DeliveryValues) {
  return {
    district: nullable(v.district),
    sector: nullable(v.sector),
    cell: nullable(v.cell),
    address_landmark: nullable(v.address_landmark),
    operating_hours: nullable(v.operating_hours),
    cold_storage_type: nullable(v.cold_storage_type),
    transport_type: nullable(v.transport_type),
    vehicle_plates: splitPlates(v.vehicle_plates),
    preferred_zone_id: nullable(v.preferred_zone_id),
    delivery_window_pref: nullable(v.delivery_window_pref),
    estimated_weekly_kg: v.estimated_weekly_kg,
    preferred_meat_type_ids: v.preferred_meat_type_ids,
    handling_pref: v.handling_pref,
    secondary_phone: v.secondary_phone ? toE164(v.secondary_phone) : null,
    billing_email: nullable(v.billing_email),
  };
}

/** The JSON shape `submit_client_onboarding` and `request_business_review` expect. */
export function toOnboardingPayload(v: OnboardingValues, noticeVersion: string) {
  const tier = v.buyer_tier;
  return {
    buyer_tier: tier,
    full_name: v.full_name,
    preferred_locale: v.preferred_locale,
    phone: v.phone ? toE164(v.phone) : null,
    contact_email: nullable(v.contact_email),
    avatar_path: nullable(v.avatar_path),
    consent: { accepted: v.consent, version: noticeVersion },
    business: {
      ...toDeliveryPayload(v),
      entity_type: tier === 'wholesale' ? nullable(v.entity_type) : null,
      trading_name: nullable(v.trading_name),
      legal_name: tier === 'wholesale' ? nullable(v.legal_name) : null,
      tin_number: nullable(v.tin_number),
      rdb_or_rca_cert_path: tier === 'wholesale' ? nullable(v.rdb_or_rca_cert_path) : null,
      business_license_path: nullable(v.business_license_path),
      authorized_rep_name: nullable(v.authorized_rep_name),
      authorized_rep_title: nullable(v.authorized_rep_title),
    },
  };
}
