import { z } from 'zod';
import { ApiError, fromDbError } from '@/lib/api/errors';
import { apiRoute, enforceLimits, ok } from '@/lib/api/route';
import { requireSession, requireStaff } from '@/lib/dal/session';

export const DELETE = apiRoute<{ params: Promise<{ id: string }> }>(async (request, { params }) => {
  const session = await requireSession(request);
  requireStaff(session, ['super_admin']);
  await enforceLimits(['adminAction', session.user.id]);
  const id = z.uuid().safeParse((await params).id);
  if (!id.success) throw new ApiError('not_found', 404);
  const { error } = await session.supabase.rpc('revoke_gate_device', { p_device_id: id.data });
  if (error) throw fromDbError(error);
  return ok({ revoked: true });
});
