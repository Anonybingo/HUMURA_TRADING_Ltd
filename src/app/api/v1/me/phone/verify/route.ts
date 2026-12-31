import { z } from 'zod';
import { ApiError, fromAuthError } from '@/lib/api/errors';
import { apiRoute, enforceLimits, ok, readJson } from '@/lib/api/route';
import { requireCookieSession } from '@/lib/dal/session';
import { toE164 } from '@/lib/phone';

const schema = z.object({
  phone: z.string().trim().min(6).max(24),
  token: z
    .string()
    .trim()
    .regex(/^\d{6}$/),
});

export const POST = apiRoute(async (request) => {
  const session = await requireCookieSession(request);
  const body = await readJson(request, schema);
  const phone = toE164(body.phone);
  if (!phone) throw new ApiError('invalid_input', 400, { fields: { phone: 'phone' } });
  await enforceLimits(['codeVerify', phone], ['accountChange', session.user.id]);

  const { error } = await session.supabase.auth.verifyOtp({
    phone,
    token: body.token,
    type: 'phone_change',
  });
  if (error) throw fromAuthError(error);
  return ok({ saved: true });
});
