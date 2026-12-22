import 'server-only';

/**
 * Server-only configuration. Importing this from a Client Component fails the build.
 * Secrets added in later phases (Supabase secret key, QR signing key, payment keys) belong here and
 * must never carry the NEXT_PUBLIC_ prefix.
 */
export function isDesignSystemEnabled(): boolean {
  return (
    process.env.NODE_ENV !== 'production' || process.env.HUMURA_ENABLE_DESIGN_SYSTEM === 'true'
  );
}
