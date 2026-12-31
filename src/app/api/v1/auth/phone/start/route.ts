import { authClient, captchaOrThrow } from '@/lib/api/auth';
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
import { allowedPhonePrefixes } from '@/lib/dal/settings';
import { canReceiveCode, toE164 } from '@/lib/phone';
import { phoneStartSchema } from '@/lib/schemas/auth';

export const POST = apiRoute(async (request) => {
  const ip = ipOf(request);
  await enforceLimits(['authIp', ip], ['otpIp', ip]);
  const body = await readJson(request, phoneStartSchema);
  const phone = toE164(body.phone);
  if (!phone) throw new ApiError('invalid_input', 400, { fields: { phone: 'phone' } });
  if (!canReceiveCode(phone, await allowedPhonePrefixes())) {
    throw new ApiError('phone_not_allowed', 400, { fields: { phone: 'phoneNotAllowed' } });
  }
  await requireAvailable(['otpCooldown', phone], ['otpPhoneDaily', phone]);
  const captchaToken = captchaOrThrow(body.captcha);

  const supabase = await authClient();
  // The same answer whether or not the number already has an account (a new one is created).
  // Name, business and buyer type only seed the application form of a brand-new account.
  const data = {
    full_name: body.full_name,
    business_name: body.business_name,
    buyer_tier: body.buyer_tier,
  };
  const { error } = await supabase.auth.signInWithOtp({
    phone,
    options: { captchaToken, channel: 'sms', data },
  });
  if (error) throw fromAuthError(error);
  await recordUse(['otpCooldown', phone], ['otpPhoneDaily', phone]);
  return ok({ sent: true, phone, resendAfter: 60 });
});
