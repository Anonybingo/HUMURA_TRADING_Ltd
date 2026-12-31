import { z } from 'zod';
import { ApiError, fromAuthError } from '@/lib/api/errors';
import {
  apiRoute,
  enforceLimits,
  ipOf,
  ok,
  readJson,
  recordUse,
  requireAvailable,
} from '@/lib/api/route';
import { requireCookieSession } from '@/lib/dal/session';
import { allowedPhonePrefixes } from '@/lib/dal/settings';
import { canReceiveCode, toE164 } from '@/lib/phone';

/** Adds or changes the sign-in phone number; a code is sent to the new number. */
export const POST = apiRoute(async (request) => {
  const session = await requireCookieSession(request);
  await enforceLimits(['accountChange', session.user.id], ['otpIp', ipOf(request)]);
  const body = await readJson(request, z.object({ phone: z.string().trim().min(6).max(24) }));
  const phone = toE164(body.phone);
  if (!phone) throw new ApiError('invalid_input', 400, { fields: { phone: 'phone' } });
  if (!canReceiveCode(phone, await allowedPhonePrefixes())) {
    throw new ApiError('phone_not_allowed', 400, { fields: { phone: 'phoneNotAllowed' } });
  }
  await requireAvailable(['otpCooldown', phone], ['otpPhoneDaily', phone]);

  const { error } = await session.supabase.auth.updateUser({ phone });
  if (error && error.code !== 'phone_exists') throw fromAuthError(error);
  await recordUse(['otpCooldown', phone], ['otpPhoneDaily', phone]);
  return ok({ sent: true, phone, resendAfter: 60 });
});
