import { ApiError } from '@/lib/api/errors';
import { apiRoute } from '@/lib/api/route';
import { requireSession } from '@/lib/dal/session';
import { imageResponse } from '@/lib/dal/files';

/** Your own photo, served from this origin (the CSP allows no other image source). */
export const GET = apiRoute(async (request) => {
  const session = await requireSession(request);
  const path = session.profile.avatar_url;
  if (!path) throw new ApiError('not_found', 404);
  return imageResponse(session.supabase, path);
});
