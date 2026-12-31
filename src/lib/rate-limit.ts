import 'server-only';
import { Ratelimit } from '@upstash/ratelimit';
import { Redis } from '@upstash/redis';
import { smsDailyCap, testStandInsAllowed, upstashConfig } from '@/lib/env.server';

/**
 * Sliding-window limits for the sensitive endpoints. Upstash in production; an in-memory stand-in only
 * where test stand-ins are allowed. With neither, every limited endpoint refuses (fail closed).
 * Mobile carriers in Rwanda share IP addresses between many people, so per-IP limits are generous and
 * the tight limits are per account or phone.
 */
const minute = 60;
const hour = 60 * minute;
const day = 24 * hour;

export const POLICIES = {
  authIp: { limit: 40, windowSeconds: 10 * minute },
  signInAccount: { limit: 10, windowSeconds: 15 * minute },
  signUpIp: { limit: 20, windowSeconds: hour },
  emailSend: { limit: 4, windowSeconds: hour },
  otpCooldown: { limit: 1, windowSeconds: 60 },
  otpPhoneDaily: { limit: 8, windowSeconds: day },
  otpIp: { limit: 30, windowSeconds: hour },
  smsPhone: { limit: 10, windowSeconds: day },
  smsGlobal: { limit: 0, windowSeconds: day }, // limit comes from SMS_DAILY_CAP
  codeVerify: { limit: 10, windowSeconds: 15 * minute },
  mfaVerify: { limit: 8, windowSeconds: 5 * minute },
  onboardingSubmit: { limit: 10, windowSeconds: hour },
  upload: { limit: 30, windowSeconds: hour },
  accountChange: { limit: 20, windowSeconds: hour },
  adminAction: { limit: 120, windowSeconds: minute },
  gateDevice: { limit: 60, windowSeconds: minute },
  gateIp: { limit: 240, windowSeconds: minute },
} as const;

export type PolicyName = keyof typeof POLICIES;

export type LimitResult =
  | { ok: true }
  | { ok: false; reason: 'limited'; retryAfterSeconds: number }
  | { ok: false; reason: 'unavailable' };

function limitOf(policy: PolicyName): number {
  return policy === 'smsGlobal' ? smsDailyCap() : POLICIES[policy].limit;
}

/** Phone numbers and emails never appear in Redis keys. */
export async function hashKey(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Buffer.from(digest).toString('base64url').slice(0, 22);
}

// ------------------------------------------------------------------ in-memory stand-in
const memory = new Map<string, number[]>();

export function memoryLimit(
  key: string,
  limit: number,
  windowSeconds: number,
  now = Date.now(),
): LimitResult {
  const windowMs = windowSeconds * 1000;
  const hits = (memory.get(key) ?? []).filter((at) => at > now - windowMs);
  if (hits.length >= limit) {
    memory.set(key, hits);
    return {
      ok: false,
      reason: 'limited',
      retryAfterSeconds: Math.ceil((hits[0]! + windowMs - now) / 1000),
    };
  }
  hits.push(now);
  memory.set(key, hits);
  if (memory.size > 5000) memory.delete(memory.keys().next().value!);
  return { ok: true };
}

/** Whether another hit would be allowed, without counting one. */
export function memoryPeek(
  key: string,
  limit: number,
  windowSeconds: number,
  now = Date.now(),
): LimitResult {
  const windowMs = windowSeconds * 1000;
  const hits = (memory.get(key) ?? []).filter((at) => at > now - windowMs);
  if (hits.length < limit) return { ok: true };
  return {
    ok: false,
    reason: 'limited',
    retryAfterSeconds: Math.ceil((hits[0]! + windowMs - now) / 1000),
  };
}

export function resetMemoryLimits() {
  memory.clear();
}

// ------------------------------------------------------------------------------ Upstash
const limiters = new Map<PolicyName, Ratelimit>();
let redis: Redis | null = null;

function upstashLimiter(policy: PolicyName, config: { url: string; token: string }) {
  let limiter = limiters.get(policy);
  if (!limiter) {
    redis ??= new Redis({ url: config.url, token: config.token, retry: { retries: 1 } });
    limiter = new Ratelimit({
      redis,
      limiter: Ratelimit.slidingWindow(limitOf(policy), `${POLICIES[policy].windowSeconds} s`),
      prefix: `humura:${policy}`,
      analytics: false,
      timeout: 3000,
    });
    limiters.set(policy, limiter);
  }
  return limiter;
}

/** Upstash settings, the in-memory stand-in ('memory'), or null when neither may be used. */
function backend(): { url: string; token: string } | 'memory' | null {
  try {
    const config = upstashConfig();
    if (config) return config;
  } catch (error) {
    console.error('Rate limiter misconfigured', (error as Error).message);
    return null;
  }
  if (testStandInsAllowed()) return 'memory';
  console.error(
    'Rate limiter unavailable: set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN',
  );
  return null;
}

const UNAVAILABLE: LimitResult = { ok: false, reason: 'unavailable' };

const limitedUntil = (reset: number): LimitResult => ({
  ok: false,
  reason: 'limited',
  retryAfterSeconds: Math.max(1, Math.ceil((reset - Date.now()) / 1000)),
});

/** Counts one hit against the limit. */
export async function rateLimit(policy: PolicyName, key: string): Promise<LimitResult> {
  const config = backend();
  if (!config) return UNAVAILABLE;
  if (config === 'memory')
    return memoryLimit(`${policy}:${key}`, limitOf(policy), POLICIES[policy].windowSeconds);

  try {
    const result = await upstashLimiter(policy, config).limit(key);
    // The library lets requests through when Redis is slow; for these endpoints that would be wrong.
    if (result.reason === 'timeout') return UNAVAILABLE;
    return result.success ? { ok: true } : limitedUntil(result.reset);
  } catch (error) {
    console.error('Rate limiter request failed', (error as Error).name);
    return UNAVAILABLE;
  }
}

/** Whether the limit still has room. Used when only successful or failed attempts should count. */
export async function peekLimit(policy: PolicyName, key: string): Promise<LimitResult> {
  const config = backend();
  if (!config) return UNAVAILABLE;
  if (config === 'memory')
    return memoryPeek(`${policy}:${key}`, limitOf(policy), POLICIES[policy].windowSeconds);

  try {
    const { remaining, reset } = await upstashLimiter(policy, config).getRemaining(key);
    return remaining > 0 ? { ok: true } : limitedUntil(reset);
  } catch (error) {
    console.error('Rate limiter request failed', (error as Error).name);
    return UNAVAILABLE;
  }
}

/** The client address as set by the hosting proxy (Vercel overwrites x-forwarded-for). */
export function clientIp(headers: Headers): string {
  return (
    headers.get('x-forwarded-for')?.split(',')[0]?.trim() || headers.get('x-real-ip') || 'unknown'
  );
}
