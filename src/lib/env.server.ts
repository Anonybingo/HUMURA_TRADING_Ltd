import 'server-only';
import { isSecretSupabaseKey } from '@/lib/env';

/**
 * Server-only configuration. Importing this from a Client Component fails the build.
 * Secrets belong here and must never carry the NEXT_PUBLIC_ prefix. Each reader validates its own
 * settings, so a mistake in one (say the QR key) never breaks an unrelated feature (sign-in).
 */
type Env = Record<string, string | undefined>;

export function isDesignSystemEnabled(): boolean {
  return (
    process.env.NODE_ENV !== 'production' || process.env.HUMURA_ENABLE_DESIGN_SYSTEM === 'true'
  );
}

/**
 * Test stand-ins (a fake CAPTCHA widget, an in-memory rate limiter, SMS codes printed to the console)
 * run only in development, or when explicitly enabled for a local production build. They can never be
 * switched on in a Vercel production deployment.
 */
export function testStandInsAllowed(env: Env = process.env): boolean {
  if (env.VERCEL_ENV === 'production') return false;
  return env.NODE_ENV !== 'production' || env.HUMURA_ALLOW_TEST_STANDINS === 'true';
}

export class ConfigError extends Error {
  override name = 'ConfigError';
}

const read = (env: Env, name: string) => env[name]?.trim() || undefined;

export function supabaseSecretKey(env: Env = process.env): string | null {
  const key = read(env, 'SUPABASE_SECRET_KEY');
  if (!key) return null;
  if (!isSecretSupabaseKey(key)) {
    throw new ConfigError('SUPABASE_SECRET_KEY must be a secret (sb_secret_…) or service_role key');
  }
  return key;
}

export function upstashConfig(env: Env = process.env): { url: string; token: string } | null {
  const url = read(env, 'UPSTASH_REDIS_REST_URL');
  const token = read(env, 'UPSTASH_REDIS_REST_TOKEN');
  if (!url && !token) return null;
  if (!url || !token) {
    throw new ConfigError(
      'set both UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN, or neither',
    );
  }
  return { url, token };
}

/** Standard Webhooks secrets for the Send SMS hook. Several (rotation) are separated by `|`. */
export function smsHookSecrets(env: Env = process.env): string[] {
  const raw = read(env, 'SEND_SMS_HOOK_SECRET');
  if (!raw) return [];
  const secrets = raw.split('|').map((part) => part.trim());
  if (!secrets.every((s) => /^v1,whsec_[A-Za-z0-9+/]{32,128}={0,2}$/.test(s))) {
    throw new ConfigError('SEND_SMS_HOOK_SECRET must look like v1,whsec_<base64>');
  }
  return secrets;
}

/** Cap on text messages per day across all users (SMS-pumping ceiling). */
export function smsDailyCap(env: Env = process.env): number {
  const value = Number(read(env, 'SMS_DAILY_CAP') ?? 500);
  return Number.isInteger(value) && value > 0 ? value : 500;
}

export function smsGateway(env: Env = process.env) {
  const url = read(env, 'SMS_GATEWAY_URL');
  if (!url) return null;
  const token = read(env, 'SMS_GATEWAY_TOKEN');
  if (!token) throw new ConfigError('SMS_GATEWAY_TOKEN is required with SMS_GATEWAY_URL');
  if (!url.startsWith('https://')) throw new ConfigError('SMS_GATEWAY_URL must be an https URL');
  return { url, token, sender: read(env, 'SMS_SENDER_ID') ?? 'HUMURA' };
}
