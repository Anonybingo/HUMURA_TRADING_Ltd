import { ApiError, fromAuthError } from '@/lib/api/errors';
import { apiRoute, enforceLimits, ok } from '@/lib/api/route';
import { requireCookieSession } from '@/lib/dal/session';

/** Starts setting up an authenticator app (staff). Verified with /mfa/verify. */
export const POST = apiRoute(async (request) => {
  const session = await requireCookieSession(request);
  if (session.profile.role === 'client') throw new ApiError('forbidden', 403);
  if (session.hasTotp) throw new ApiError('invalid_state', 409);
  await enforceLimits(['mfaVerify', session.user.id]);

  // An abandoned earlier set-up would block a new one.
  for (const factor of session.user.factors ?? []) {
    if (factor.status !== 'unverified') continue;
    const { error } = await session.supabase.auth.mfa.unenroll({ factorId: factor.id });
    if (error) throw fromAuthError(error);
  }
  const { data, error } = await session.supabase.auth.mfa.enroll({
    factorType: 'totp',
    issuer: 'HUMURA',
    friendlyName: `HUMURA ${new Date().toISOString().slice(0, 19)}`,
  });
  if (error) throw fromAuthError(error);
  return ok({ factorId: data.id, uri: data.totp.uri, secret: data.totp.secret });
});
