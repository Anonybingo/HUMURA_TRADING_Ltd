import { fromDbError } from '@/lib/api/errors';
import { apiRoute, enforceLimits, ok, readJson } from '@/lib/api/route';
import { requireClient, requireSession } from '@/lib/dal/session';
import { PRIVACY_NOTICE_VERSION } from '@/lib/privacy';
import { onboardingSchema, toOnboardingPayload } from '@/lib/schemas/onboarding';

/** Sends the business application for review (the database checks everything again). */
export const POST = apiRoute(async (request) => {
  const session = await requireSession(request);
  requireClient(session);
  await enforceLimits(['onboardingSubmit', session.user.id]);
  const schema = onboardingSchema({
    needsPhone: !session.profile.phone,
    needsEmail: !session.profile.email,
  });
  const body = await readJson(request, schema);
  const { error } = await session.supabase.rpc('submit_client_onboarding', {
    p_payload: toOnboardingPayload(body, PRIVACY_NOTICE_VERSION),
  });
  if (error) throw fromDbError(error);
  return ok({ next: '/portal' });
});
