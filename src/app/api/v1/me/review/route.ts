import { ApiError, fromDbError } from '@/lib/api/errors';
import { apiRoute, enforceLimits, ok, readJson } from '@/lib/api/route';
import { requireClient, requireSession } from '@/lib/dal/session';
import { PRIVACY_NOTICE_VERSION } from '@/lib/privacy';
import { onboardingSchema, toOnboardingPayload } from '@/lib/schemas/onboarding';

/** An approved client changes business identity (name, TIN, tier, documents): review again. */
export const POST = apiRoute(async (request) => {
  const session = await requireSession(request);
  requireClient(session);
  if (session.profile.account_status !== 'approved') throw new ApiError('invalid_state', 409);
  await enforceLimits(['onboardingSubmit', session.user.id]);
  const body = await readJson(request, onboardingSchema({ needsPhone: false, needsEmail: false }));
  const { error } = await session.supabase.rpc('request_business_review', {
    p_payload: toOnboardingPayload(body, PRIVACY_NOTICE_VERSION),
  });
  if (error) throw fromDbError(error);
  return ok({ next: '/portal' });
});
