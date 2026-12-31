import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ApiError } from '@/lib/api/errors';

/** Streams an avatar with the caller's own access (storage RLS decides who may read it). */
export async function imageResponse(supabase: SupabaseClient, path: string): Promise<Response> {
  const { data, error } = await supabase.storage.from('avatars').download(path);
  if (error || !data) throw new ApiError('not_found', 404);
  return new Response(data, {
    headers: {
      'content-type': 'image/webp',
      'cache-control': 'private, no-store',
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; sandbox",
    },
  });
}
