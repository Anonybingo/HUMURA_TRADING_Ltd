import { authClient, callbackUrl, captchaOrThrow } from '@/lib/api/auth';
import { fromAuthError } from '@/lib/api/errors';
import {
  apiRoute,
  enforceLimits,
  ipOf,
  ok,
  readJson,
  recordUse,
  requireAvailable,
} from '@/lib/api/route';
import { resetRequestSchema } from '@/lib/schemas/auth';

export const POST = apiRoute(async (request) => {
  await enforceLimits(['authIp', ipOf(request)]);
  const body = await readJson(request, resetRequestSchema);
  await requireAvailable(['emailSend', body.email]);
  const captchaToken = captchaOrThrow(body.captcha);

  const supabase = await authClient();
  // Supabase answers the same way whether or not the address has an account.
  const { error } = await supabase.auth.resetPasswordForEmail(body.email, {
    captchaToken,
    redirectTo: callbackUrl(body.locale, '/auth/reset'),
  });
  if (error) throw fromAuthError(error);
  await recordUse(['emailSend', body.email]);
  return ok({ checkEmail: true });
});
