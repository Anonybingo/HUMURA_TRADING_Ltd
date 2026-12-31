import { z } from 'zod';
import { fromDbError } from '@/lib/api/errors';
import { apiRoute, enforceLimits, ok, readJson } from '@/lib/api/route';
import { requireSession } from '@/lib/dal/session';
import { LOCALES } from '@/lib/schemas/auth';

export const PATCH = apiRoute(async (request) => {
  const session = await requireSession(request);
  await enforceLimits(['accountChange', session.user.id]);
  const { locale } = await readJson(request, z.object({ locale: z.enum(LOCALES) }));
  const { error } = await session.supabase
    .from('profiles')
    .update({ preferred_locale: locale })
    .eq('id', session.user.id);
  if (error) throw fromDbError(error);
  return ok({ locale });
});
