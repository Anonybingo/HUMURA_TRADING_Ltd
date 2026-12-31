import { authClient, captchaOrThrow, signedIn } from '@/lib/api/auth';
import { fromAuthError } from '@/lib/api/errors';
import {
  apiRoute,
  enforceLimits,
  ipOf,
  readJson,
  recordUse,
  requireAvailable,
} from '@/lib/api/route';
import { signInSchema } from '@/lib/schemas/auth';

export const POST = apiRoute(async (request) => {
  await enforceLimits(['authIp', ipOf(request)]);
  const body = await readJson(request, signInSchema);
  await requireAvailable(['signInAccount', body.email]);
  const captchaToken = captchaOrThrow(body.captcha);

  const supabase = await authClient();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: body.email,
    password: body.password,
    options: { captchaToken },
  });
  if (error) {
    // Only wrong passwords count towards the per-account limit.
    if (error.code === 'invalid_credentials') await recordUse(['signInAccount', body.email]);
    throw fromAuthError(error);
  }
  return signedIn(supabase, data.session, data.user, body.next);
});
