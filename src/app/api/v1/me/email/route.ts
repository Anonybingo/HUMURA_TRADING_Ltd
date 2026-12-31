import { z } from 'zod';
import { callbackUrl } from '@/lib/api/auth';
import { fromAuthError } from '@/lib/api/errors';
import {
  apiRoute,
  enforceLimits,
  ok,
  readJson,
  recordUse,
  requireAvailable,
} from '@/lib/api/route';
import { requireCookieSession } from '@/lib/dal/session';
import { emailSchema, localeSchema } from '@/lib/schemas/auth';

export const POST = apiRoute(async (request) => {
  const session = await requireCookieSession(request);
  await enforceLimits(['accountChange', session.user.id]);
  const body = await readJson(request, z.object({ email: emailSchema, locale: localeSchema }));
  await requireAvailable(['emailSend', body.email]);

  const { error } = await session.supabase.auth.updateUser(
    { email: body.email },
    { emailRedirectTo: callbackUrl(body.locale, '/portal/settings') },
  );
  // An address used by another account gets the same answer (its owner receives nothing).
  if (error && error.code !== 'email_exists') throw fromAuthError(error);
  await recordUse(['emailSend', body.email]);
  return ok({ checkEmail: true });
});
