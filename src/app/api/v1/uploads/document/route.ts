import { apiRoute, ok } from '@/lib/api/route';
import { storeUpload } from '@/lib/api/upload';
import { processDocument } from '@/services/uploads';

export const POST = apiRoute(async (request) => {
  const path = await storeUpload(request, 'documents', processDocument);
  return ok({ path });
});
