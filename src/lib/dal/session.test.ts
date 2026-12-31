import { describe, expect, it } from 'vitest';
import { aalOfToken, bearerToken, landingPath, requireStaff, type Profile } from './session';

const profile = (over: Partial<Profile> = {}): Profile => ({
  id: 'u1',
  role: 'client',
  full_name: 'Test',
  phone: null,
  email: null,
  buyer_tier: null,
  requested_buyer_tier: null,
  avatar_url: null,
  preferred_locale: 'en',
  account_status: 'incomplete_profile',
  customer_code: null,
  qr_key_id: null,
  qr_signature: null,
  approved_at: null,
  rejection_reason: null,
  onboarding_completed_at: null,
  created_at: '2026-12-01T00:00:00Z',
  ...over,
});
const staff = profile({ role: 'super_admin', account_status: 'approved' });
const token = (claims: object) =>
  `x.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.y`;

describe('session helpers', () => {
  it('reads a bearer token and the assurance level', () => {
    expect(
      bearerToken(new Request('http://a', { headers: { authorization: 'Bearer abc.def' } })),
    ).toBe('abc.def');
    expect(
      bearerToken(new Request('http://a', { headers: { authorization: 'Basic abc' } })),
    ).toBeNull();
    expect(aalOfToken(token({ aal: 'aal2' }))).toBe('aal2');
    expect(aalOfToken(token({}))).toBe('aal1');
    expect(aalOfToken('not-a-token')).toBe('aal1');
  });

  it.each([
    ['a new client', { profile: profile(), aal: 'aal1', hasTotp: false }, undefined, '/portal'],
    [
      'a client with a next page',
      { profile: profile(), aal: 'aal1', hasTotp: false },
      '/portal/settings',
      '/portal/settings',
    ],
    [
      'a client asking for admin',
      { profile: profile(), aal: 'aal1', hasTotp: false },
      '/admin',
      '/portal',
    ],
    [
      'a client with an authenticator',
      { profile: profile(), aal: 'aal1', hasTotp: true },
      undefined,
      '/auth/mfa',
    ],
    ['new staff', { profile: staff, aal: 'aal1', hasTotp: false }, undefined, '/auth/mfa/enroll'],
    [
      'staff with an authenticator',
      { profile: staff, aal: 'aal1', hasTotp: true },
      '/admin/devices',
      '/auth/mfa?next=%2Fadmin%2Fdevices',
    ],
    [
      'verified staff',
      { profile: staff, aal: 'aal2', hasTotp: true },
      '/portal/onboarding',
      '/admin',
    ],
    [
      'an outside address',
      { profile: profile(), aal: 'aal1', hasTotp: false },
      '//evil.example',
      '/portal',
    ],
    [
      'suspended staff',
      { profile: { ...staff, account_status: 'suspended' }, aal: 'aal1', hasTotp: false },
      undefined,
      '/portal',
    ],
  ] as const)('sends %s to the right place', (_name, session, next, expected) => {
    expect(landingPath(session, next)).toBe(expected);
  });

  it('lets only verified staff with the right role act', () => {
    const roles = ['super_admin'] as const;
    expect(() => requireStaff({ profile: staff, aal: 'aal2' }, roles)).not.toThrow();
    expect(() => requireStaff({ profile: staff, aal: 'aal1' }, roles)).toThrow('mfa_required');
    expect(() => requireStaff({ profile: profile(), aal: 'aal2' }, roles)).toThrow('forbidden');
    expect(() =>
      requireStaff({ profile: { ...staff, role: 'gate_officer' }, aal: 'aal2' }, roles),
    ).toThrow('forbidden');
    expect(() =>
      requireStaff({ profile: { ...staff, account_status: 'suspended' }, aal: 'aal2' }, roles),
    ).toThrow('forbidden');
  });
});
