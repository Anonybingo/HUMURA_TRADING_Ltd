import { describe, expect, it } from 'vitest';
import { buildContentSecurityPolicy, createNonce, isProtectedPath } from './csp';

const LOCALES = ['en', 'rw', 'fr'];
const directive = (policy: string, name: string) =>
  policy.split('; ').find((part) => part.startsWith(`${name} `)) ?? '';

describe('isProtectedPath', () => {
  it.each([
    '/en/portal',
    '/rw/gate/scan',
    '/fr/admin',
    '/en/auth/sign-in',
    '/portal',
    '/en/%61dmin',
    '/EN/Admin',
  ])('protects %s', (path) => expect(isProtectedPath(path, LOCALES)).toBe(true));

  it.each(['/', '/en', '/en/portalx', '/en/help', '/fr/~offline', '/en/products/admin'])(
    'leaves %s public',
    (path) => expect(isProtectedPath(path, LOCALES)).toBe(false),
  );
});

describe('buildContentSecurityPolicy', () => {
  const base = { supabaseUrl: 'https://abc.supabase.co', isDev: false, isHttps: true };

  it('uses a nonce and strict-dynamic on protected routes, with no inline scripts', () => {
    const policy = buildContentSecurityPolicy({ ...base, nonce: 'abc123' });
    const scripts = directive(policy, 'script-src');
    expect(scripts).toContain("'nonce-abc123'");
    expect(scripts).toContain("'strict-dynamic'");
    expect(scripts).not.toContain("'unsafe-inline'");
    expect(scripts).not.toContain("'unsafe-eval'");
  });

  it('keeps public pages free of nonces and frames', () => {
    const policy = buildContentSecurityPolicy(base);
    expect(policy).not.toContain('nonce-');
    expect(directive(policy, 'frame-src')).toBe("frame-src 'none'");
    expect(directive(policy, 'frame-ancestors')).toBe("frame-ancestors 'none'");
    expect(directive(policy, 'object-src')).toBe("object-src 'none'");
  });

  it('allows the Supabase origin over https and wss', () => {
    const connect = directive(buildContentSecurityPolicy(base), 'connect-src');
    expect(connect).toContain('https://abc.supabase.co');
    expect(connect).toContain('wss://abc.supabase.co');
  });

  it('allows eval only in development', () => {
    expect(buildContentSecurityPolicy({ ...base, isDev: true })).toContain("'unsafe-eval'");
    expect(buildContentSecurityPolicy(base)).not.toContain("'unsafe-eval'");
  });

  it('upgrades insecure requests only over https', () => {
    expect(buildContentSecurityPolicy(base)).toContain('upgrade-insecure-requests');
    expect(buildContentSecurityPolicy({ ...base, isHttps: false })).not.toContain(
      'upgrade-insecure-requests',
    );
  });

  it('ignores a malformed or non-http Supabase URL', () => {
    for (const supabaseUrl of ['not a url', 'javascript:alert(1)']) {
      const policy = buildContentSecurityPolicy({ ...base, supabaseUrl });
      expect(directive(policy, 'connect-src')).toBe("connect-src 'self'");
    }
  });
});

describe('createNonce', () => {
  it('returns a fresh base64 value each time', () => {
    const nonces = new Set(Array.from({ length: 50 }, createNonce));
    expect(nonces.size).toBe(50);
    for (const nonce of nonces) expect(nonce).toMatch(/^[A-Za-z0-9+/]{22}==$/);
  });
});
