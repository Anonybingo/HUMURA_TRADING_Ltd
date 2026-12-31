import { fromAuthError } from '@/lib/api/errors';
import { apiRoute, enforceLimits, ok, readJson } from '@/lib/api/route';
import { landingPath, requireCookieSession } from '@/lib/dal/session';
import { mfaVerifySchema } from '@/lib/schemas/auth';

export const POST = apiRoute(async (request) => {
  const session = await requireCookieSession(request);
  await enforceLimits(['mfaVerify', session.user.id]);
  const body = await readJson(request, mfaVerifySchema);

  const { error } = await session.supabase.auth.mfa.challengeAndVerify({
    factorId: body.factor_id,
    code: body.code,
  });
  if (error) throw fromAuthError(error);
  return ok({
    next: landingPath({ profile: session.profile, aal: 'aal2', hasTotp: true }, body.next),
  });
});
