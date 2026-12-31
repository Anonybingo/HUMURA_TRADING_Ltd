import { z } from '@/lib/zod';

/**
 * Public (browser-safe) configuration. NEXT_PUBLIC_* values are inlined into the client bundle, so
 * nothing secret may pass through here: a Supabase secret or service_role key is rejected outright and
 * the build fails.
 */
function decodeJwtRole(token: string): string | undefined {
  const payload = token.split('.')[1];
  if (!payload) return undefined;
  try {
    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    const role = (JSON.parse(json) as { role?: unknown }).role;
    return typeof role === 'string' ? role : undefined;
  } catch {
    return undefined;
  }
}

export function isSecretSupabaseKey(key: string): boolean {
  return key.startsWith('sb_secret_') || decodeJwtRole(key) === 'service_role';
}

const schema = z
  .object({
    appUrl: z.url().default('http://localhost:3000'),
    supabaseUrl: z.url().optional(),
    supabaseKey: z
      .string()
      .min(1)
      .refine((key) => !isSecretSupabaseKey(key), {
        message: 'must be the publishable key, never a secret or service_role key',
      })
      .optional(),
  })
  .refine((env) => Boolean(env.supabaseUrl) === Boolean(env.supabaseKey), {
    message:
      'set both NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, or neither',
  });

export type PublicEnv = {
  appUrl: string;
  supabase: { url: string; key: string } | null;
};

export function parsePublicEnv(raw: Record<string, string | undefined>): PublicEnv {
  const result = schema.safeParse({
    appUrl: raw.NEXT_PUBLIC_APP_URL || undefined,
    supabaseUrl: raw.NEXT_PUBLIC_SUPABASE_URL || undefined,
    supabaseKey: raw.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || undefined,
  });
  if (!result.success) {
    // Messages only: never echo the values.
    const problems = result.error.issues.map((issue) => issue.message).join('; ');
    throw new Error(`Invalid public environment configuration: ${problems}`);
  }
  const { appUrl, supabaseUrl, supabaseKey } = result.data;
  return {
    appUrl,
    supabase: supabaseUrl && supabaseKey ? { url: supabaseUrl, key: supabaseKey } : null,
  };
}

// Each variable is referenced literally so Next.js can inline it.
export const publicEnv = parsePublicEnv({
  NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
});
