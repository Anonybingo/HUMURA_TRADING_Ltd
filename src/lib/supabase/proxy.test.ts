import { NextRequest, NextResponse } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

const getClaims = vi.fn();
const createServerClient = vi.fn();
vi.mock('@supabase/ssr', () => ({ createServerClient }));

async function load(configured: boolean) {
  vi.resetModules();
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', configured ? 'https://abc.supabase.co' : '');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', configured ? 'sb_publishable_abc' : '');
  return import('./proxy');
}

const signedIn = () =>
  new NextRequest('http://localhost:3000/en/portal', {
    headers: { cookie: 'sb-abc-auth-token.0=old' },
  });

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe('refreshSupabaseSession', () => {
  it('does nothing for visitors without an auth cookie', async () => {
    const { refreshSupabaseSession } = await load(true);
    await refreshSupabaseSession(new NextRequest('http://localhost:3000/en'));
    expect(createServerClient).not.toHaveBeenCalled();
  });

  it('does nothing when Supabase is not configured', async () => {
    const { refreshSupabaseSession } = await load(false);
    await refreshSupabaseSession(signedIn());
    expect(createServerClient).not.toHaveBeenCalled();
  });

  it('copies refreshed cookies and cache headers to request and response', async () => {
    createServerClient.mockImplementation((_url, _key, options) => ({
      auth: {
        getClaims: getClaims.mockImplementation(async () => {
          options.cookies.setAll(
            [{ name: 'sb-abc-auth-token.0', value: 'new', options: { path: '/' } }],
            { 'cache-control': 'private, no-store' },
          );
        }),
      },
    }));
    const { refreshSupabaseSession } = await load(true);
    const request = signedIn();
    const apply = await refreshSupabaseSession(request);
    const response = NextResponse.next();
    apply(response);

    expect(getClaims).toHaveBeenCalledOnce();
    expect(request.cookies.get('sb-abc-auth-token.0')?.value).toBe('new');
    expect(response.cookies.get('sb-abc-auth-token.0')?.value).toBe('new');
    expect(response.headers.get('cache-control')).toBe('private, no-store');
  });

  it('keeps serving when the auth server is unreachable', async () => {
    createServerClient.mockReturnValue({
      auth: { getClaims: vi.fn().mockRejectedValue(new TypeError('fetch failed')) },
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { refreshSupabaseSession } = await load(true);
    await expect(refreshSupabaseSession(signedIn())).resolves.toBeTypeOf('function');
  });
});
