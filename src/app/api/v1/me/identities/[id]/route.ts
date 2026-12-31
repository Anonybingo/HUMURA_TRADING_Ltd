import { ApiError, fromAuthError } from '@/lib/api/errors';
import { apiRoute, enforceLimits, ok } from '@/lib/api/route';
import { requireCookieSession } from '@/lib/dal/session';

export const DELETE = apiRoute<{ params: Promise<{ id: string }> }>(async (request, { params }) => {
  const session = await requireCookieSession(request);
  await enforceLimits(['accountChange', session.user.id]);
  const { id } = await params;
  const identities = session.user.identities ?? [];
  const identity = identities.find((item) => item.identity_id === id);
  if (!identity) throw new ApiError('not_found', 404);
  if (identities.length < 2) throw new ApiError('last_identity', 409);
  const { error } = await session.supabase.auth.unlinkIdentity(identity);
  if (error) throw fromAuthError(error);
  return ok({ removed: true });
});
