import { authClient, signedIn } from '@/lib/api/auth';
import { fromAuthError } from '@/lib/api/errors';
import { apiRoute, enforceLimits, ipOf, ok, readJson } from '@/lib/api/route';
import { emailCodeSchema } from '@/lib/schemas/auth';

const NEXT = {
  signup: '/portal/onboarding',
  recovery: '/auth/reset',
  email_change: '/portal/settings',
} as const;

export const POST = apiRoute(async (request) => {
  await enforceLimits(['authIp', ipOf(request)]);
  const body = await readJson(request, emailCodeSchema);
  await enforceLimits(['codeVerify', body.email]);

  const supabase = await authClient();
  const type = body.type === 'signup' ? 'email' : body.type;
  const { data, error } = await supabase.auth.verifyOtp({
    email: body.email,
    token: body.token,
    type,
  });
  if (error) throw fromAuthError(error);
  // Changing email can need a second code from the other address before anything is signed in.
  if (!data.session || !data.user) return ok({ pending: true });
  return signedIn(supabase, data.session, data.user, NEXT[body.type]);
});
