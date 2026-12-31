import { createServerClient, type SetAllCookies } from '@supabase/ssr';
import type { NextRequest, NextResponse } from 'next/server';
import { publicEnv } from '@/lib/env';
import { sessionCookieOptions } from './cookies';

type CookiesToSet = Parameters<SetAllCookies>[0];

const AUTH_COOKIE = /^sb-.+-auth-token(\.\d+)?$/;

/**
 * Keeps the Supabase auth cookies fresh. It updates the request cookies (so Server Components see the
 * new tokens) and returns a function that copies them onto the outgoing response.
 *
 * This is NOT an authorization check. Server code and Postgres RLS decide what a user may do.
 */
export async function refreshSupabaseSession(
  request: NextRequest,
): Promise<(response: NextResponse) => void> {
  const { supabase } = publicEnv;
  const signedIn = request.cookies.getAll().some(({ name }) => AUTH_COOKIE.test(name));
  if (!supabase || !signedIn) return () => {};

  let pending: CookiesToSet = [];
  let cacheHeaders: Record<string, string> = {};

  const client = createServerClient(supabase.url, supabase.key, {
    cookieOptions: sessionCookieOptions(),
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (cookies, headers) => {
        pending = cookies;
        cacheHeaders = headers ?? {};
        for (const { name, value } of cookies) request.cookies.set(name, value);
      },
    },
  });

  try {
    await client.auth.getClaims();
  } catch (error) {
    // An unreachable auth server must not take the site down; protected data still requires a valid token.
    console.warn('Supabase session refresh failed', error instanceof Error ? error.name : 'unknown');
  }

  return (response) => {
    for (const { name, value, options } of pending) response.cookies.set(name, value, options);
    for (const [key, value] of Object.entries(cacheHeaders)) response.headers.set(key, value);
  };
}
