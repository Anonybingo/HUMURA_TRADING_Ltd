import 'server-only';
import { smsGateway, testStandInsAllowed } from '@/lib/env.server';
import { maskPhone } from '@/lib/phone';

/**
 * Outgoing text messages. A Rwandan SMS gateway plugs in here: the generic adapter posts JSON with a
 * bearer token; change the body if the chosen provider expects something else.
 */
export async function sendSms(phone: string, message: string): Promise<void> {
  const gateway = smsGateway();
  if (gateway) {
    const response = await fetch(gateway.url, {
      method: 'POST',
      headers: { authorization: `Bearer ${gateway.token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ to: phone, sender: gateway.sender, message }),
      // Supabase gives the hook 5 seconds in total.
      signal: AbortSignal.timeout(3500),
    });
    if (!response.ok) throw new Error(`SMS gateway answered ${response.status}`);
    return;
  }
  if (testStandInsAllowed()) {
    // console.warn survives the production log stripping, so local test builds show the code too.
    console.warn(`[SMS stand-in] to ${maskPhone(phone)}: ${message}`);
    return;
  }
  throw new Error('No SMS gateway is configured (SMS_GATEWAY_URL)');
}
