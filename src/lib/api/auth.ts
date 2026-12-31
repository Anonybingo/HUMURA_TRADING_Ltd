import 'server-only';
import type { Session as AuthSession, SupabaseClient, User } from '@supabase/supabase-js';
import { currentCaptchaMode } from '@/lib/captcha.server';
import { aalOfToken, landingPath, sessionFrom } from '@/lib/dal/session';
import { publicEnv } from '@/lib/env';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { checkCaptchaToken } from '@/lib/turnstile';
import { ApiError } from './errors';
import { ok } from './route';

export async function authClient(): Promise<SupabaseClient> {
  const supabase = await createSupabaseServerClient();
  if (!supabase) throw new ApiError('unavailable', 503);
  return supabase;
}

/** The token to hand to Supabase Auth, or an error when the check is missing. */
export function captchaOrThrow(token: string | undefined): string | undefined {
  const check = checkCaptchaToken(currentCaptchaMode(), token);
  if (check.ok) return check.forward;
  if (check.reason === 'unavailable') throw new ApiError('unavailable', 503);
  throw new ApiError('captcha_failed', 400, { fields: { captcha: 'captcha' } });
}

/** Where Supabase sends email links and Google sign-in back to. */
export function callbackUrl(locale: string, next: string): string {
  const url = new URL('/auth/callback', publicEnv.appUrl);
  url.searchParams.set('locale', locale);
  url.searchParams.set('next', next);
  return url.toString();
}

/** Answer to a successful sign-in: the locale-less path to open next. */
export async function signedIn(
  supabase: SupabaseClient,
  auth: AuthSession,
  user: User,
  next?: string | null,
) {
  const session = await sessionFrom(supabase, user, aalOfToken(auth.access_token), 'cookie');
  return ok({ next: session ? landingPath(session, next) : '/portal' });
}
