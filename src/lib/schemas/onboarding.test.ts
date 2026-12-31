import { describe, expect, it } from 'vitest';
import { canReceiveCode, toE164 } from '@/lib/phone';
import { safeNextPath } from '@/lib/auth/redirect';
import { passwordStrength } from '@/lib/auth/password';
import { onboardingSchema, toOnboardingPayload } from './onboarding';

const zone = '11111111-1111-4111-8111-111111111111';
const retail = {
  buyer_tier: 'retail',
  full_name: 'Aline Uwase',
  trading_name: 'Aline Butchery',
  district: 'Kamonyi',
  sector: 'Runda',
  cell: 'Ruyenzi',
  address_landmark: 'Next to the market',
  operating_hours: '07:00-19:00',
  cold_storage_type: 'deep_freezer',
  preferred_zone_id: zone,
  estimated_weekly_kg: '120',
  consent: true,
};
const errorsFor = (value: object, needs = { needsPhone: false, needsEmail: false }) => {
  const result = onboardingSchema(needs).safeParse(value);
  if (result.success) return {};
  return Object.fromEntries(result.error.issues.map((i) => [i.path.join('.'), i.message]));
};

describe('business application', () => {
  it('accepts a complete retail application', () => {
    const result = onboardingSchema({ needsPhone: false, needsEmail: false }).safeParse(retail);
    expect(result.error?.issues ?? []).toEqual([]);
    const payload = toOnboardingPayload(result.data!, '2026-12-v1');
    expect(payload).toMatchObject({
      buyer_tier: 'retail',
      consent: { accepted: true, version: '2026-12-v1' },
    });
  });

  it('asks for consent, a phone and an email when missing', () => {
    const errors = errorsFor({ ...retail, consent: false }, { needsPhone: true, needsEmail: true });
    expect(errors).toMatchObject({
      consent: 'consent',
      phone: 'required',
      contact_email: 'required',
    });
  });

  it.each(['12345678', '000000000', '999999999', '1234567890'])('refuses TIN %s', (tin_number) => {
    expect(errorsFor({ ...retail, tin_number })).toHaveProperty('tin_number', 'tin');
  });

  it('asks a wholesaler for company papers', () => {
    const errors = errorsFor({ ...retail, buyer_tier: 'wholesale', trading_name: '' });
    expect(Object.keys(errors)).toEqual(
      expect.arrayContaining(['legal_name', 'entity_type', 'tin_number', 'rdb_or_rca_cert_path']),
    );
  });
});

describe('phone numbers and addresses', () => {
  it.each([
    ['0788 123 456', '+250788123456'],
    ['788123456', '+250788123456'],
    ['+250788123456', '+250788123456'],
    ['12', null],
  ])('normalises %s', (input, expected) => {
    expect(toE164(input)).toBe(expected);
  });

  it('sends codes only to allowed countries and Rwandan mobiles', () => {
    expect(canReceiveCode('+250788123456')).toBe(true);
    expect(canReceiveCode('+250252123456')).toBe(false);
    expect(canReceiveCode('+14155550100')).toBe(false);
  });

  it.each([
    'https://evil.example',
    '//evil.example',
    '/\\evil.example',
    '/portal/x',
    '/admin/applications/../../x',
  ])('refuses next=%s', (next) => {
    expect(safeNextPath(next)).toBeNull();
  });

  it('keeps allowlisted pages, without the locale', () => {
    expect(safeNextPath('/fr/portal/settings?x=1')).toBe('/portal/settings');
  });

  it('rates passwords', () => {
    expect(passwordStrength('')).toBe(0);
    expect(passwordStrength('short')).toBe(1);
    expect(passwordStrength('Correct-Horse-Battery-9')).toBeGreaterThanOrEqual(3);
  });
});
