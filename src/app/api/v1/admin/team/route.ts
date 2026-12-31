import { z } from 'zod';
import { ApiError, fromDbError } from '@/lib/api/errors';
import { apiRoute, enforceLimits, ok, readJson } from '@/lib/api/route';
import { findVerifiedAccount } from '@/lib/dal/admin';
import { requireSession, requireStaff } from '@/lib/dal/session';
import { emailSchema } from '@/lib/schemas/auth';

const schema = z.object({
  email: emailSchema,
  role: z.enum([
    'client',
    'super_admin',
    'factory_manager',
    'finance_officer',
    'gate_officer',
    'dispatcher',
  ]),
});

/** Gives an existing account a staff role (or takes it back). The database keeps one super_admin. */
export const POST = apiRoute(async (request) => {
  const session = await requireSession(request);
  requireStaff(session, ['super_admin']);
  await enforceLimits(['adminAction', session.user.id]);
  const body = await readJson(request, schema);
  const profileId = await findVerifiedAccount(session, body.email);
  if (!profileId) throw new ApiError('not_found', 404, { fields: { email: 'noVerifiedAccount' } });
  if (profileId === session.user.id)
    throw new ApiError('forbidden', 403, { fields: { email: 'ownRole' } });
  const { error } = await session.supabase.rpc('set_staff_role', {
    p_profile_id: profileId,
    p_role: body.role,
  });
  if (error?.message.includes('HM_LAST_SUPER_ADMIN')) {
    throw new ApiError('forbidden', 403, { fields: { email: 'lastSuperAdmin' } });
  }
  if (error) throw fromDbError(error);
  return ok({ profileId, role: body.role });
});
