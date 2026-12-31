import createIntlMiddleware from 'next-intl/middleware';
import type { NextRequest } from 'next/server';
import { routing } from '@/i18n/routing';
import { publicEnv } from '@/lib/env';
import { buildContentSecurityPolicy, createNonce, isProtectedPath } from '@/lib/security/csp';
import { refreshSupabaseSession } from '@/lib/supabase/proxy';

const handleLocale = createIntlMiddleware(routing);

/**
 * Next.js 16 `proxy` (formerly `middleware`): locale routing, Content-Security-Policy, cache headers and
 * Supabase cookie refresh. It is deliberately NOT an authorization boundary. That lives in server code
 * next to the data and in Postgres RLS.
 */
export async function proxy(request: NextRequest) {
  const isProtected = isProtectedPath(request.nextUrl.pathname, routing.locales);
  const nonce = isProtected ? createNonce() : undefined;
  const csp = buildContentSecurityPolicy({
    nonce,
    supabaseUrl: publicEnv.supabase?.url,
    isDev: process.env.NODE_ENV === 'development',
    isHttps:
      request.nextUrl.protocol === 'https:' || request.headers.get('x-forwarded-proto') === 'https',
  });

  // Next.js takes the nonce from the *request* CSP header, so never let a client-supplied one through.
  request.headers.delete('x-nonce');
  request.headers.delete('content-security-policy');
  request.headers.delete('content-security-policy-report-only');
  if (nonce) {
    request.headers.set('x-nonce', nonce);
    request.headers.set('content-security-policy', csp);
  }

  const applySession = await refreshSupabaseSession(request);
  const response = handleLocale(request);
  applySession(response);

  response.headers.set('content-security-policy', csp);
  if (isProtected) response.headers.set('cache-control', 'private, no-store, max-age=0');
  return response;
}

export const config = {
  matcher: [
    // Pages only: skip API routes, the (unlocalised) auth callback, Next internals and files.
    '/((?!api|_next|_vercel|auth/callback|.*\\..*).*)',
    // Protected surfaces are always covered, even when a segment contains a dot.
    '/(en|rw|fr)/(auth|portal|gate|admin)/:path*',
  ],
};
