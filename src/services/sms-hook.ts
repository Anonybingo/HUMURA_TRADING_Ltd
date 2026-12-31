import 'server-only';
import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * Standard Webhooks verification for Supabase's Send SMS hook:
 * HMAC-SHA256 over `<webhook-id>.<webhook-timestamp>.<raw body>`.
 */
export const TOLERANCE_SECONDS = 5 * 60;

export function signWebhook(secret: string, id: string, timestamp: number, body: string): string {
  const key = Buffer.from(secret.replace(/^v1,whsec_/, ''), 'base64');
  return `v1,${createHmac('sha256', key).update(`${id}.${timestamp}.${body}`).digest('base64')}`;
}

export function verifyWebhook(
  body: string,
  headers: Headers,
  secrets: string[],
  now = Date.now(),
): boolean {
  const id = headers.get('webhook-id');
  const timestamp = Number(headers.get('webhook-timestamp'));
  const signatures = headers.get('webhook-signature');
  if (!id || !signatures || !Number.isInteger(timestamp)) return false;
  if (Math.abs(now / 1000 - timestamp) > TOLERANCE_SECONDS) return false;

  const presented = signatures.split(' ').map((s) => Buffer.from(s));
  return secrets.some((secret) => {
    const expected = Buffer.from(signWebhook(secret, id, timestamp, body));
    return presented.some((s) => s.length === expected.length && timingSafeEqual(s, expected));
  });
}
