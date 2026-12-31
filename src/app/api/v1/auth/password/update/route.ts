import { fromAuthError } from '@/lib/api/errors';
import { apiRoute, enforceLimits, ok, readJson } from '@/lib/api/route';
import { landingPath, requireCookieSession } from '@/lib/dal/session';
import { passwordUpdateSchema } from '@/lib/schemas/auth';

export const POST = apiRoute(async (request) => {
  const session = await requireCookieSession(request);
  await enforceLimits(['accountChange', session.user.id]);
  const body = await readJson(request, passwordUpdateSchema);

  const { error } = await session.supabase.auth.updateUser({ password: body.password });
  if (error) throw fromAuthError(error);
  // Whoever else is signed in with the old password is signed out.
  const others = await session.supabase.auth.signOut({ scope: 'others' });
  if (others.error)
    console.error('Could not end other sessions', others.error.code ?? others.error.status);
  return ok({ next: landingPath(session) });
});
