import 'server-only';
import { isAuthRetryableFetchError, type SupabaseClient, type User } from '@supabase/supabase-js';
import { cache } from 'react';
import { ApiError, fromDbError } from '@/lib/api/errors';
import { safeNextPath } from '@/lib/auth/redirect';
import type { BuyerTier } from '@/lib/schemas/auth';
import { createSupabaseBearerClient, createSupabaseServerClient } from '@/lib/supabase/server';

export type StaffRole =
  'super_admin' | 'factory_manager' | 'finance_officer' | 'gate_officer' | 'dispatcher';
export type AppRole = 'client' | StaffRole;
export type AccountStatus =
  'incomplete_profile' | 'pending_approval' | 'approved' | 'rejected' | 'suspended';

export type Profile = {
  id: string;
  role: AppRole;
  full_name: string | null;
  phone: string | null;
  email: string | null;
  buyer_tier: BuyerTier | null;
  requested_buyer_tier: BuyerTier | null;
  avatar_url: string | null;
  preferred_locale: 'en' | 'rw' | 'fr';
  account_status: AccountStatus;
  customer_code: string | null;
  qr_key_id: string | null;
  qr_signature: string | null;
  approved_at: string | null;
  rejection_reason: string | null;
  onboarding_completed_at: string | null;
  created_at: string;
};

export const PROFILE_COLUMNS =
  'id, role, full_name, phone, email, buyer_tier, requested_buyer_tier, avatar_url, preferred_locale, account_status, customer_code, qr_key_id, qr_signature, approved_at, rejection_reason, onboarding_completed_at, created_at';

export type Session = {
  supabase: SupabaseClient;
  user: User;
  aal: 'aal1' | 'aal2';
  /** A verified authenticator app is set up for this account. */
  hasTotp: boolean;
  profile: Profile;
  via: 'cookie' | 'bearer';
};

export function bearerToken(request: Request): string | null {
  return /^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization') ?? '')?.[1] ?? null;
}

/** Only ever used on a token the Auth server has just accepted. */
export function aalOfToken(token: string): 'aal1' | 'aal2' {
  try {
    const payload = JSON.parse(
      Buffer.from(token.split('.')[1] ?? '', 'base64url').toString('utf8'),
    ) as {
      aal?: unknown;
    };
    return payload.aal === 'aal2' ? 'aal2' : 'aal1';
  } catch {
    return 'aal1';
  }
}

const hasVerifiedTotp = (user: User) =>
  user.factors?.some((factor) => factor.factor_type === 'totp' && factor.status === 'verified') ??
  false;

/** Builds the session for a user the Auth server has just accepted. */
export async function sessionFrom(
  supabase: SupabaseClient,
  user: User,
  aal: Session['aal'],
  via: Session['via'],
): Promise<Session | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select(PROFILE_COLUMNS)
    .eq('id', user.id)
    .maybeSingle<Profile>();
  if (error) throw fromDbError(error);
  if (!data) return null;
  return { supabase, user, aal, hasTotp: hasVerifiedTotp(user), profile: data, via };
}

/** `getUser()` asks the Auth server, so a revoked or forged session is refused. */
async function load(token: string | null): Promise<Session | null> {
  const supabase = token ? createSupabaseBearerClient(token) : await createSupabaseServerClient();
  if (!supabase) return null;
  const { data, error } = await supabase.auth.getUser(token ?? undefined);
  if (error) {
    if (isAuthRetryableFetchError(error) || (error.status ?? 0) >= 500)
      throw new ApiError('unavailable', 503);
    return null;
  }
  if (!data.user) return null;
  // getClaims() verifies the same token and reads its MFA level.
  const { data: verified, error: claimsError } = await supabase.auth.getClaims(token ?? undefined);
  if (claimsError || !verified) return null;
  const aal = verified.claims.aal === 'aal2' ? 'aal2' : 'aal1';
  return sessionFrom(supabase, data.user, aal, token ? 'bearer' : 'cookie');
}

/** For Server Components: the signed-in browser user, looked up once per request. */
export const currentSession = cache(() => load(null));

export async function requireSession(request: Request): Promise<Session> {
  const session = await load(bearerToken(request));
  if (!session) throw new ApiError('unauthenticated', 401);
  return session;
}

/** Password, MFA and identity changes act on the browser session; mobile apps call Supabase for them. */
export async function requireCookieSession(request: Request): Promise<Session> {
  if (bearerToken(request)) throw new ApiError('forbidden', 403);
  const session = await load(null);
  if (!session) throw new ApiError('unauthenticated', 401);
  return session;
}

export const isActiveStaff = (profile: Profile) =>
  profile.role !== 'client' && profile.account_status === 'approved';

/** Staff actions need the right role, an active account and a completed authenticator step. */
export function requireStaff(
  session: Pick<Session, 'profile' | 'aal'>,
  roles: readonly StaffRole[],
) {
  const { role, account_status } = session.profile;
  if (role === 'client' || account_status !== 'approved' || !roles.includes(role)) {
    throw new ApiError('forbidden', 403);
  }
  if (session.aal !== 'aal2') throw new ApiError('mfa_required', 403);
}

export function requireClient(session: Pick<Session, 'profile'>) {
  if (session.profile.role !== 'client') throw new ApiError('forbidden', 403);
}

/**
 * Where to send someone after signing in (locale-less path). Staff and anyone with an authenticator
 * app must finish the second step first. `next` is honoured only if allowlisted and suitable.
 */
export function landingPath(
  session: Pick<Session, 'aal' | 'hasTotp' | 'profile'>,
  next?: string | null,
): string {
  const staff = isActiveStaff(session.profile);
  const wanted = safeNextPath(next);
  const suits = (path: string) =>
    staff
      ? path.startsWith('/admin') || path === '/auth/reset' || path === '/portal/settings'
      : !path.startsWith('/admin');
  const suitable = wanted && suits(wanted) ? wanted : null;
  if (session.aal !== 'aal2' && (session.hasTotp || staff)) {
    const step = session.hasTotp ? '/auth/mfa' : '/auth/mfa/enroll';
    return suitable ? `${step}?next=${encodeURIComponent(suitable)}` : step;
  }
  return suitable ?? (staff ? '/admin' : '/portal');
}
