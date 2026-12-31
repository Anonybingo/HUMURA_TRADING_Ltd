/**
 * Cloudflare Turnstile. Supabase Auth verifies the token (Auth → Attack protection → CAPTCHA), so it
 * also covers requests sent straight to the Supabase API. Without a site key a local stand-in widget is
 * used where test stand-ins are allowed; otherwise the protected forms stay closed.
 */
export const STANDIN_CAPTCHA_TOKEN = 'humura-standin-captcha';

export type CaptchaMode = { kind: 'live'; siteKey: string } | { kind: 'standin' } | { kind: 'off' };

export function captchaMode(siteKey: string | undefined, standInsAllowed: boolean): CaptchaMode {
  if (siteKey) return { kind: 'live', siteKey };
  return standInsAllowed ? { kind: 'standin' } : { kind: 'off' };
}

export type CaptchaCheck =
  { ok: true; forward: string | undefined } | { ok: false; reason: 'missing' | 'unavailable' };

/** What to do with a submitted token: forward it to Supabase (live), accept the stand-in, or refuse. */
export function checkCaptchaToken(mode: CaptchaMode, token: string | undefined): CaptchaCheck {
  if (mode.kind === 'off') return { ok: false, reason: 'unavailable' };
  if (!token || token.length > 2048) return { ok: false, reason: 'missing' };
  if (mode.kind === 'standin') {
    return token === STANDIN_CAPTCHA_TOKEN
      ? { ok: true, forward: undefined }
      : { ok: false, reason: 'missing' };
  }
  return { ok: true, forward: token };
}
