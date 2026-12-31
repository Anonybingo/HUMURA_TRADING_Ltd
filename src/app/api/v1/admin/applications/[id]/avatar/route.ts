import { z } from 'zod';
import { ApiError } from '@/lib/api/errors';
import { apiRoute } from '@/lib/api/route';
import { getApplication } from '@/lib/dal/admin';
import { imageResponse } from '@/lib/dal/files';
import { requireSession } from '@/lib/dal/session';

export const GET = apiRoute<{ params: Promise<{ id: string }> }>(async (request, { params }) => {
  const session = await requireSession(request);
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) throw new ApiError('not_found', 404);
  const { profile } = await getApplication(session, id); // checks the staff role
  if (!profile.avatar_url) throw new ApiError('not_found', 404);
  return imageResponse(session.supabase, profile.avatar_url);
});
