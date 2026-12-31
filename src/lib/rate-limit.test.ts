import { afterEach, describe, expect, it, vi } from 'vitest';
import { hashKey, peekLimit, rateLimit, resetMemoryLimits } from './rate-limit';
import { captchaMode, checkCaptchaToken, STANDIN_CAPTCHA_TOKEN } from './turnstile';

afterEach(() => {
  resetMemoryLimits();
  vi.unstubAllEnvs();
});

describe('rate limits (in-memory stand-in)', () => {
  it('blocks after the limit and says when to retry', async () => {
    expect(await rateLimit('otpCooldown', 'k')).toEqual({ ok: true });
    const second = await rateLimit('otpCooldown', 'k');
    expect(second).toMatchObject({ ok: false, reason: 'limited' });
  });

  it('peeking does not count', async () => {
    for (let i = 0; i < 3; i += 1)
      expect(await peekLimit('otpCooldown', 'p')).toEqual({ ok: true });
    await rateLimit('otpCooldown', 'p');
    expect(await peekLimit('otpCooldown', 'p')).toMatchObject({ ok: false, reason: 'limited' });
  });

  it('refuses to run without Upstash in production', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('HUMURA_ALLOW_TEST_STANDINS', '');
    expect(await rateLimit('authIp', 'x')).toEqual({ ok: false, reason: 'unavailable' });
    spy.mockRestore();
  });

  it('keeps personal data out of keys', async () => {
    const key = await hashKey('+250788000000');
    expect(key).not.toContain('788');
    expect(key).toHaveLength(22);
  });
});

describe('CAPTCHA modes', () => {
  it('is off without a site key when stand-ins are not allowed', () => {
    expect(captchaMode(undefined, false)).toEqual({ kind: 'off' });
    expect(checkCaptchaToken({ kind: 'off' }, 'anything')).toEqual({
      ok: false,
      reason: 'unavailable',
    });
  });

  it('forwards live tokens and accepts only the stand-in token in stand-in mode', () => {
    expect(checkCaptchaToken({ kind: 'live', siteKey: 's' }, 'tok')).toEqual({
      ok: true,
      forward: 'tok',
    });
    expect(checkCaptchaToken({ kind: 'live', siteKey: 's' }, undefined)).toEqual({
      ok: false,
      reason: 'missing',
    });
    expect(checkCaptchaToken({ kind: 'standin' }, STANDIN_CAPTCHA_TOKEN)).toEqual({
      ok: true,
      forward: undefined,
    });
    expect(checkCaptchaToken({ kind: 'standin' }, 'other')).toEqual({
      ok: false,
      reason: 'missing',
    });
  });
});
