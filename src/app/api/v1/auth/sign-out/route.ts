import { authClient } from '@/lib/api/auth';
import { fromAuthError } from '@/lib/api/errors';
import { apiRoute, ok, readJson } from '@/lib/api/route';
import { signOutSchema } from '@/lib/schemas/auth';

/** `local` ends this browser's session; `global` ends every session on every device. */
export const POST = apiRoute(async (request) => {
  const { scope } = await readJson(request, signOutSchema);
  const supabase = await authClient();
  const { error } = await supabase.auth.signOut({ scope });
  // A session that is already gone counts as signed out; a server failure does not.
  if (error && (error.status ?? 500) >= 500) throw fromAuthError(error);
  return ok({ signedOut: true });
});
