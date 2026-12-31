import 'server-only';
import { createServerClient } from '@supabase/ssr';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { publicEnv } from '@/lib/env';
import { supabaseSecretKey } from '@/lib/env.server';
import { sessionCookieOptions } from './cookies';

/** Cookie-based client for the signed-in browser user (Server Components and route handlers). */
export async function createSupabaseServerClient(): Promise<SupabaseClient | null> {
  const { supabase } = publicEnv;
  if (!supabase) return null;
  const store = await cookies();
  return createServerClient(supabase.url, supabase.key, {
    cookieOptions: sessionCookieOptions(),
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          for (const { name, value, options } of list) store.set(name, value, options);
        } catch {
          // Server Components cannot set cookies; src/proxy.ts keeps the session fresh for them.
        }
      },
    },
  });
}

/** For mobile apps and gate devices: acts as the user named by an `Authorization: Bearer` token. */
export function createSupabaseBearerClient(accessToken: string): SupabaseClient | null {
  const { supabase } = publicEnv;
  if (!supabase) return null;
  return createClient(supabase.url, supabase.key, {
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

/**
 * Service client that bypasses RLS. Only for work no user token may do (writing uploads after the
 * server has checked them, reading settings for the SMS hook). Null when no secret key is set.
 */
export function createSupabaseAdminClient(): SupabaseClient | null {
  const { supabase } = publicEnv;
  const key = supabaseSecretKey();
  if (!supabase || !key) return null;
  return createClient(supabase.url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
