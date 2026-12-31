import 'server-only';
import { testStandInsAllowed } from '@/lib/env.server';
import { captchaMode } from '@/lib/turnstile';

export function currentCaptchaMode() {
  return captchaMode(
    process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY?.trim() || undefined,
    testStandInsAllowed(),
  );
}
