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
import { emailResendSchema } from '@/lib/schemas/auth';

/** Sends the sign-up confirmation email again (the code in the first one expires). */
export const POST = apiRoute(async (request) => {
  await enforceLimits(['authIp', ipOf(request)]);
  const body = await readJson(request, emailResendSchema);
  await requireAvailable(['emailSend', body.email]);
  const captchaToken = captchaOrThrow(body.captcha);

  const supabase = await authClient();
  // Supabase answers the same way whether or not an unconfirmed account exists for the address.
  const { error } = await supabase.auth.resend({
    type: 'signup',
    email: body.email,
    options: { captchaToken, emailRedirectTo: callbackUrl(body.locale, '/portal/onboarding') },
  });
  if (error) throw fromAuthError(error);
  await recordUse(['emailSend', body.email]);
  return ok({ checkEmail: true });
});
