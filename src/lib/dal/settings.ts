import 'server-only';
import { DEFAULT_PHONE_PREFIX } from '@/lib/phone';
import { createSupabaseAdminClient } from '@/lib/supabase/server';

/** Country codes that may receive codes (`auth.allowed_phone_prefixes`), +250 if unreadable. */
export async function allowedPhonePrefixes(): Promise<string[]> {
  const admin = createSupabaseAdminClient();
  if (!admin) return [DEFAULT_PHONE_PREFIX];
  const { data, error } = await admin
    .from('app_settings')
    .select('value')
    .eq('key', 'auth.allowed_phone_prefixes')
    .maybeSingle<{ value: unknown }>();
  if (error) console.error('Could not read allowed phone prefixes', error.code);
  const value = data?.value;
  const valid =
    Array.isArray(value) && value.length > 0 && value.every((p) => /^\+\d{1,4}$/.test(String(p)));
  return valid ? (value as string[]) : [DEFAULT_PHONE_PREFIX];
}
