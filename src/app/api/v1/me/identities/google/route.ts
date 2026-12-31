import { z } from 'zod';
import { callbackUrl } from '@/lib/api/auth';
import { ApiError, fromAuthError } from '@/lib/api/errors';
import { apiRoute, enforceLimits, ok, readJson } from '@/lib/api/route';
import { requireCookieSession } from '@/lib/dal/session';
import { localeSchema } from '@/lib/schemas/auth';

/** Links a Google account to this one. The browser is then sent to the returned Google URL. */
export const POST = apiRoute(async (request) => {
  const session = await requireCookieSession(request);
  await enforceLimits(['accountChange', session.user.id]);
  const { locale } = await readJson(request, z.object({ locale: localeSchema }));
  const { data, error } = await session.supabase.auth.linkIdentity({
    provider: 'google',
    options: { redirectTo: callbackUrl(locale, '/portal/settings'), skipBrowserRedirect: true },
  });
  if (error) throw fromAuthError(error);
  if (!data.url) throw new ApiError('unavailable', 503);
  return ok({ url: data.url });
});
