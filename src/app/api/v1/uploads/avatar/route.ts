import { apiRoute, ok } from '@/lib/api/route';
import { storeUpload } from '@/lib/api/upload';
import { processAvatar } from '@/services/uploads';

export const POST = apiRoute(async (request) => {
  const path = await storeUpload(request, 'avatars', async (bytes) => ({
    data: await processAvatar(bytes),
    extension: 'webp',
    contentType: 'image/webp',
  }));
  return ok({ path });
});
