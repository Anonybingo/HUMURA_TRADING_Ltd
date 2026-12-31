import { ApiError, fromDbError } from '@/lib/api/errors';
import { apiRoute, enforceLimits, ok, readJson } from '@/lib/api/route';
import { requireClient, requireSession } from '@/lib/dal/session';
import { deliveryDetailsSchema, toDeliveryPayload } from '@/lib/schemas/onboarding';

/** Delivery details an approved client may change without a new review. */
export const PATCH = apiRoute(async (request) => {
  const session = await requireSession(request);
  requireClient(session);
  const { account_status, buyer_tier } = session.profile;
  if (account_status !== 'approved' || !buyer_tier) throw new ApiError('forbidden', 403);
  await enforceLimits(['accountChange', session.user.id]);
  const body = await readJson(request, deliveryDetailsSchema(buyer_tier));
  const { error } = await session.supabase.rpc('update_my_delivery_details', {
    p_payload: toDeliveryPayload(body),
  });
  if (error) throw fromDbError(error);
  return ok({ saved: true });
});
