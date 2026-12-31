import { authClient, callbackUrl, captchaOrThrow, signedIn } from '@/lib/api/auth';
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
import { signUpSchema } from '@/lib/schemas/auth';

export const POST = apiRoute(async (request) => {
  const ip = ipOf(request);
  await enforceLimits(['authIp', ip], ['signUpIp', ip]);
  const body = await readJson(request, signUpSchema);
  await requireAvailable(['emailSend', body.email]);
  const captchaToken = captchaOrThrow(body.captcha);

  const supabase = await authClient();
  const { data, error } = await supabase.auth.signUp({
    email: body.email,
    password: body.password,
    options: {
      captchaToken,
      emailRedirectTo: callbackUrl(body.locale, '/portal/onboarding'),
      data: {
        full_name: body.full_name,
        buyer_tier: body.buyer_tier,
        business_name: body.business_name,
      },
    },
  });
  // An address that already has an account gets the same answer as a new one.
  if (error && error.code !== 'user_already_exists' && error.code !== 'email_exists')
    throw fromAuthError(error);
  await recordUse(['emailSend', body.email]);
  if (data.session && data.user)
    return signedIn(supabase, data.session, data.user, '/portal/onboarding');
  return ok({ checkEmail: true });
});
