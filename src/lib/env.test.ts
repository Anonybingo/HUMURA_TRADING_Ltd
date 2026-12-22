import { describe, expect, it } from 'vitest';
import { isSecretSupabaseKey, parsePublicEnv } from './env';

const jwt = (role: string) =>
  `header.${Buffer.from(JSON.stringify({ role })).toString('base64url')}.signature`;
const URL_VALUE = 'https://abc.supabase.co';

describe('public environment', () => {
  it('works with nothing configured', () => {
    expect(parsePublicEnv({})).toEqual({ appUrl: 'http://localhost:3000', supabase: null });
  });

  it('accepts a publishable key', () => {
    expect(
      parsePublicEnv({
        NEXT_PUBLIC_SUPABASE_URL: URL_VALUE,
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_abc',
      }).supabase,
    ).toEqual({ url: URL_VALUE, key: 'sb_publishable_abc' });
  });

  it.each(['sb_secret_abc', jwt('service_role')])('refuses a secret key (%#)', (key) => {
    expect(isSecretSupabaseKey(key)).toBe(true);
    expect(() =>
      parsePublicEnv({
        NEXT_PUBLIC_SUPABASE_URL: URL_VALUE,
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key,
      }),
    ).toThrow(/never a secret/);
  });

  it('accepts a legacy anon key', () => {
    expect(isSecretSupabaseKey(jwt('anon'))).toBe(false);
  });

  it('requires the URL and key together', () => {
    expect(() => parsePublicEnv({ NEXT_PUBLIC_SUPABASE_URL: URL_VALUE })).toThrow(/both/);
  });

  it('does not echo values in errors', () => {
    expect(() =>
      parsePublicEnv({
        NEXT_PUBLIC_SUPABASE_URL: URL_VALUE,
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_TOPSECRET',
      }),
    ).toThrow(expect.objectContaining({ message: expect.not.stringContaining('TOPSECRET') }));
  });
});
