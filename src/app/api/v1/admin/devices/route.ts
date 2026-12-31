import { z } from 'zod';
import { fromDbError } from '@/lib/api/errors';
import { apiRoute, enforceLimits, ok, readJson } from '@/lib/api/route';
import { requireSession, requireStaff } from '@/lib/dal/session';

/** Registers a gate device. The returned token is shown once and never stored in readable form. */
export const POST = apiRoute(async (request) => {
  const session = await requireSession(request);
  requireStaff(session, ['super_admin']);
  await enforceLimits(['adminAction', session.user.id]);
  const { label } = await readJson(
    request,
    z.object({ label: z.string().trim().min(2, 'required').max(80) }),
  );
  const { data, error } = await session.supabase.rpc('register_gate_device', { p_label: label });
  if (error) throw fromDbError(error);
  const created = data as { device_id: string; device_token: string };
  return ok({ deviceId: created.device_id, token: created.device_token }, 201);
});
