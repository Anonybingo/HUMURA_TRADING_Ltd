import 'server-only';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { publicEnv } from '@/lib/env';
import { ConfigError } from '@/lib/env.server';
import {
  clientIp,
  hashKey,
  peekLimit,
  rateLimit,
  type LimitResult,
  type PolicyName,
} from '@/lib/rate-limit';
import type { ApiFailure } from './codes';
import { ApiError } from './errors';

const NO_STORE = { 'cache-control': 'no-store' };

export const ok = <T>(data: T, status = 200) =>
  NextResponse.json(data, { status, headers: NO_STORE });

export function fail(error: ApiError) {
  const body: ApiFailure = {
    error: { code: error.code, fields: error.fields, retryAfter: error.retryAfter },
  };
  const headers: Record<string, string> = { ...NO_STORE };
  if (error.retryAfter) headers['retry-after'] = String(error.retryAfter);
  return NextResponse.json(body, { status: error.status, headers });
}

/**
 * Cross-site request forgery guard for cookie sessions: browsers always send Origin on POST/PATCH/
 * DELETE, and it must be this app. Requests carrying a Bearer token (mobile, gate devices) cannot be
 * forged by another site, so they are exempt.
 */
export function assertSameOrigin(request: Request) {
  if (request.headers.get('authorization')?.startsWith('Bearer ')) return;
  const origin = request.headers.get('origin');
  const site = request.headers.get('sec-fetch-site');
  if (site && site !== 'same-origin' && site !== 'none') throw new ApiError('forbidden', 403);
  if (!origin) return;
  const allowed = new Set([new URL(publicEnv.appUrl).host, request.headers.get('host')]);
  const host = URL.canParse(origin) ? new URL(origin).host : null;
  if (!host || !allowed.has(host)) throw new ApiError('forbidden', 403);
}

type Handler<C> = (request: Request, context: C) => Promise<Response>;

/** Wraps a route handler: same-origin check on writes, and errors turned into the JSON error shape. */
export function apiRoute<C = unknown>(handler: Handler<C>, { sameOrigin = true } = {}): Handler<C> {
  return async (request, context) => {
    try {
      if (sameOrigin && request.method !== 'GET' && request.method !== 'HEAD')
        assertSameOrigin(request);
      return await handler(request, context);
    } catch (error) {
      if (error instanceof ApiError) return fail(error);
      if (error instanceof ConfigError) {
        console.error('Configuration problem:', error.message);
        return fail(new ApiError('unavailable', 503));
      }
      console.error(
        'Request failed',
        request.method,
        new URL(request.url).pathname,
        (error as Error).name,
      );
      return fail(new ApiError('server_error', 500));
    }
  };
}

/** Reads the body, giving up as soon as it passes `maxBytes` (also for chunked requests). */
export async function readBytes(
  request: Request,
  maxBytes: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > maxBytes) throw new ApiError('bad_request', 413);
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (request.body) {
    const reader = request.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new ApiError('bad_request', 413);
      }
      chunks.push(value);
    }
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

export async function readJson<S extends z.ZodType>(
  request: Request,
  schema: S,
  maxBytes = 20_000,
): Promise<z.output<S>> {
  const raw = new TextDecoder().decode(await readBytes(request, maxBytes));
  let body: unknown;
  try {
    body = raw ? JSON.parse(raw) : {};
  } catch {
    throw new ApiError('bad_request', 400);
  }
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = issue.path.join('.') || 'form';
      fields[key] ??= /^[a-zA-Z]+$/.test(issue.message) ? issue.message : 'invalid';
    }
    throw new ApiError('invalid_input', 400, { fields });
  }
  return parsed.data;
}

type Limit = [PolicyName, string];

function reject(result: LimitResult) {
  if (result.ok) return;
  if (result.reason === 'unavailable') throw new ApiError('unavailable', 503);
  throw new ApiError('rate_limited', 429, { retryAfter: result.retryAfterSeconds });
}

/** Counts a hit on each limit and throws once one is exhausted. Keys holding personal data are hashed. */
export async function enforceLimits(...limits: Limit[]) {
  for (const [policy, key] of limits) reject(await rateLimit(policy, await hashKey(key)));
}

/**
 * Checks limits without counting. Paired with `recordUse` so that requests Supabase rejects (a bad
 * CAPTCHA, say) cannot use up someone else's quota.
 */
export async function requireAvailable(...limits: Limit[]) {
  for (const [policy, key] of limits) reject(await peekLimit(policy, await hashKey(key)));
}

export async function recordUse(...limits: Limit[]) {
  for (const [policy, key] of limits) await rateLimit(policy, await hashKey(key));
}

export const ipOf = (request: Request) => clientIp(request.headers);
