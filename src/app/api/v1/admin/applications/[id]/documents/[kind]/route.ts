import { z } from 'zod';
import { ApiError } from '@/lib/api/errors';
import { apiRoute, enforceLimits } from '@/lib/api/route';
import { getApplication } from '@/lib/dal/admin';
import { requireSession, requireStaff } from '@/lib/dal/session';

type Context = { params: Promise<{ id: string; kind: string }> };

/** Opens an uploaded certificate or licence through a link that expires after one minute. */
export const GET = apiRoute<Context>(async (request, { params }) => {
  const session = await requireSession(request);
  requireStaff(session, ['super_admin']);
  await enforceLimits(['adminAction', session.user.id]);
  const { id, kind } = await params;
  if (!z.uuid().safeParse(id).success || (kind !== 'certificate' && kind !== 'license')) {
    throw new ApiError('not_found', 404);
  }
  const { business } = await getApplication(session, id);
  const path =
    kind === 'certificate' ? business?.rdb_or_rca_cert_path : business?.business_license_path;
  if (!path) throw new ApiError('not_found', 404);
  const { data, error } = await session.supabase.storage
    .from('documents')
    .createSignedUrl(path, 60);
  if (error || !data) throw new ApiError('not_found', 404);
  return new Response(null, {
    status: 302,
    headers: {
      location: data.signedUrl,
      'cache-control': 'no-store',
      'referrer-policy': 'no-referrer',
    },
  });
});
