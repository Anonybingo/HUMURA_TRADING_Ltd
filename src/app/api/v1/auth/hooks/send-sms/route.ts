import { NextResponse } from 'next/server';
import { z } from 'zod';
import { readBytes } from '@/lib/api/route';
import { allowedPhonePrefixes } from '@/lib/dal/settings';
import { smsHookSecrets } from '@/lib/env.server';
import { canReceiveCode } from '@/lib/phone';
import { hashKey, rateLimit } from '@/lib/rate-limit';
import { sendSms } from '@/services/sms';
import { verifyWebhook } from '@/services/sms-hook';

/**
 * Supabase Auth "Send SMS" hook. Supabase calls this only after its own checks (CAPTCHA, cooldown),
 * with a Standard Webhooks signature over the raw body.
 */
const payloadSchema = z.object({
  user: z.object({ phone: z.string().optional(), new_phone: z.string().optional() }),
  sms: z.object({ otp: z.string().regex(/^\d{4,10}$/), phone: z.string().optional() }),
});

const answer = (status: number, message?: string) =>
  NextResponse.json(message ? { error: { http_code: status, message } } : {}, {
    status,
    headers: { 'cache-control': 'no-store' },
  });

export async function POST(request: Request) {
  try {
    const secrets = smsHookSecrets();
    if (!secrets.length) return answer(503, 'SMS hook is not configured');
    const body = new TextDecoder().decode(await readBytes(request, 20_000));
    if (!verifyWebhook(body, request.headers, secrets)) return answer(401, 'Invalid signature');
    const payload = payloadSchema.safeParse(JSON.parse(body));
    if (!payload.success) return answer(400, 'Invalid payload');

    // `sms.phone` is the number the code is for (also during a number change). Stored without "+".
    const { user, sms } = payload.data;
    const raw = sms.phone || user.phone || user.new_phone || '';
    const phone = raw ? (raw.startsWith('+') ? raw : `+${raw}`) : null;
    if (!phone || !canReceiveCode(phone, await allowedPhonePrefixes()))
      return answer(403, 'Number not allowed');

    for (const [policy, key] of [
      ['smsPhone', phone],
      ['smsGlobal', 'all'],
    ] as const) {
      const limit = await rateLimit(policy, await hashKey(key));
      if (!limit.ok) return answer(limit.reason === 'limited' ? 429 : 503, 'SMS limit reached');
    }

    await sendSms(phone, `HUMURA code: ${sms.otp}. Do not share it.`);
    return answer(200);
  } catch (error) {
    console.error('SMS hook failed', (error as Error).message);
    return answer(500, 'SMS could not be sent');
  }
}
