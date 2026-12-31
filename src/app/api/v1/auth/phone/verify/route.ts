import { authClient, signedIn } from '@/lib/api/auth';
import { ApiError, fromAuthError } from '@/lib/api/errors';
import { apiRoute, enforceLimits, ipOf, readJson } from '@/lib/api/route';
import { toE164 } from '@/lib/phone';
import { phoneVerifySchema } from '@/lib/schemas/auth';

export const POST = apiRoute(async (request) => {
  await enforceLimits(['authIp', ipOf(request)]);
  const body = await readJson(request, phoneVerifySchema);
  const phone = toE164(body.phone);
  if (!phone) throw new ApiError('invalid_input', 400, { fields: { phone: 'phone' } });
  await enforceLimits(['codeVerify', phone]);

  const supabase = await authClient();
  const { data, error } = await supabase.auth.verifyOtp({ phone, token: body.token, type: 'sms' });
  if (error) throw fromAuthError(error);
  if (!data.session || !data.user) throw new ApiError('invalid_code', 400);
  return signedIn(supabase, data.session, data.user, body.next);
});
