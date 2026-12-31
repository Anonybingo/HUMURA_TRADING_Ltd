'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { PendingPlaceholder } from '@/components/ui/pending-placeholder';
import { callApi, goTo } from '@/lib/api/client';
import type { CaptchaMode } from '@/lib/turnstile';
import { CaptchaField, useCaptcha } from '../forms/captcha-field';
import { OtpInput } from '../forms/otp-input';
import type { CodeTarget } from './studio-values';
import { useFailure } from './use-failure';

const RESEND_SECONDS = 60;

/** Types the 6-digit code from a text message or an email, and asks for a new one when needed. */
export function CodeStep({
  target,
  captchaMode,
  next,
  onBack,
}: {
  target: CodeTarget;
  captchaMode: CaptchaMode;
  next: string | null;
  onBack: () => void;
}) {
  const locale = useLocale();
  const t = useTranslations('Auth');
  const errors = useTranslations('Errors');
  const captcha = useCaptcha();
  const { show, message, failure } = useFailure();
  const [code, setCode] = useState('');
  const [wait, setWait] = useState(target.wait);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait((seconds) => seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  async function verify(value: string) {
    if (pending || value.length !== 6) return;
    setPending(true);
    show(null);
    const result =
      target.kind === 'phone'
        ? await callApi<{ next?: string }>('/api/v1/auth/phone/verify', {
            body: { phone: target.value, token: value, next: next ?? undefined, locale },
          })
        : await callApi<{ next?: string }>('/api/v1/auth/email/verify-code', {
            body: { email: target.value, token: value, type: target.kind, locale },
          });
    if (result.ok && result.data.next) return goTo(locale, result.data.next);
    setPending(false);
    if (result.ok || result.code === 'invalid_code') setCode('');
    show(result.ok ? { code: 'invalid_code' } : result);
  }

  async function resend() {
    if (captchaMode.kind !== 'off' && !captcha.token) return show({ code: 'captcha' });
    setPending(true);
    show(null);
    const path = {
      phone: '/api/v1/auth/phone/start',
      signup: '/api/v1/auth/email/resend',
      recovery: '/api/v1/auth/password/reset',
    }[target.kind];
    const who = target.kind === 'phone' ? { phone: target.value } : { email: target.value };
    const result = await callApi(path, { body: { ...who, captcha: captcha.token, locale } });
    captcha.reset();
    setPending(false);
    if (!result.ok) return show(result);
    setCode('');
    setWait(RESEND_SECONDS);
  }

  const sentence = target.unconfirmed
    ? errors('email_not_confirmed')
    : target.kind === 'phone'
      ? t('codeSentPhone', { phone: target.value })
      : target.kind === 'signup'
        ? t('checkEmailSignUp', { email: target.value })
        : t('checkEmailReset', { email: target.value });

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void verify(code);
      }}
      className="space-y-5"
    >
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight">
          {target.kind === 'phone' ? t('verifyCode') : t('checkEmailTitle')}
        </h1>
        <p role="status" className="mt-2 text-steel-700">
          {sentence}
        </p>
      </div>

      {message ? <Alert variant="error">{message}</Alert> : null}

      <OtpInput
        label={t('codeLabel')}
        value={code}
        onChange={(value) => {
          setCode(value);
          if (value.length === 6) void verify(value);
        }}
        error={failure?.code === 'invalid_code' ? errors('invalid_code') : undefined}
        autoFocus
        disabled={pending}
      />

      <Button type="submit" size="lg" className="w-full" disabled={pending || code.length !== 6}>
        {pending ? <PendingPlaceholder inline /> : t('verifyCode')}
      </Button>

      <CaptchaField mode={captchaMode} captcha={captcha} locale={locale} />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button type="button" variant="ghost" onClick={onBack}>
          {target.kind === 'phone' ? t('changeNumber') : t('back')}
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => void resend()}
          disabled={pending || wait > 0}
        >
          {wait > 0 ? t('resendIn', { seconds: wait }) : t('resend')}
        </Button>
      </div>
    </form>
  );
}
