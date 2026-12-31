import { authClient, signedIn } from '@/lib/api/auth';
import { fromAuthError } from '@/lib/api/errors';
import { apiRoute, enforceLimits, ipOf, ok, readJson } from '@/lib/api/route';
import { confirmSchema } from '@/lib/schemas/auth';

/** Completes an emailed link (`token_hash`). A button press, so mail scanners cannot use it up. */
export const POST = apiRoute(async (request) => {
  await enforceLimits(['authIp', ipOf(request)]);
  const body = await readJson(request, confirmSchema);

  const supabase = await authClient();
  const { data, error } = await supabase.auth.verifyOtp({
    token_hash: body.token_hash,
    type: body.type,
  });
  if (error) throw fromAuthError(error);
  if (!data.session || !data.user) return ok({ pending: true });
  const next =
    body.type === 'recovery'
      ? '/auth/reset'
      : body.type === 'email_change'
        ? '/portal/settings'
        : '/portal';
  return signedIn(supabase, data.session, data.user, next);
});
