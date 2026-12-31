import 'server-only';
import { ApiError } from './errors';
import { enforceLimits, readBytes } from './route';
import { requireClient, requireSession } from '@/lib/dal/session';
import { createSupabaseAdminClient } from '@/lib/supabase/server';
import { MAX_UPLOAD_BYTES } from '@/lib/upload-limits';
import { UploadError } from '@/services/uploads';

type Processed = { data: Uint8Array; extension: string; contentType: string };

/**
 * Shared by the upload routes: who may upload, reading the file, checking and re-encoding it, then
 * storing it under the user's own folder with a random name. Returns the storage path.
 */
export async function storeUpload(
  request: Request,
  bucket: 'avatars' | 'documents',
  process: (bytes: Uint8Array) => Promise<Processed>,
): Promise<string> {
  const session = await requireSession(request);
  requireClient(session);
  // Only while filling in an application, or (approved) preparing a change for review.
  if (!['incomplete_profile', 'rejected', 'approved'].includes(session.profile.account_status)) {
    throw new ApiError('invalid_state', 409);
  }
  await enforceLimits(['upload', session.user.id]);
  const admin = createSupabaseAdminClient();
  if (!admin) throw new ApiError('unavailable', 503);

  const type = request.headers.get('content-type') ?? '';
  if (!type.startsWith('multipart/form-data')) throw new ApiError('bad_request', 415);
  const raw = await readBytes(request, MAX_UPLOAD_BYTES + 64_000).catch((error: unknown) => {
    throw error instanceof ApiError && error.status === 413
      ? new ApiError('file_too_large', 413)
      : error;
  });
  const form = await new Response(new Blob([raw as BlobPart]), {
    headers: { 'content-type': type },
  })
    .formData()
    .catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof Blob))
    throw new ApiError('invalid_input', 400, { fields: { file: 'required' } });

  let processed: Processed;
  try {
    processed = await process(new Uint8Array(await file.arrayBuffer()));
  } catch (error) {
    if (!(error instanceof UploadError)) throw error;
    throw new ApiError(error.code, error.code === 'file_too_large' ? 413 : 400);
  }

  const path = `${session.user.id}/${crypto.randomUUID()}.${processed.extension}`;
  const { error } = await admin.storage
    .from(bucket)
    .upload(path, processed.data, { contentType: processed.contentType, upsert: false });
  if (error) {
    console.error('Upload failed', bucket, error.message);
    throw new ApiError('unavailable', 503);
  }
  return path;
}
