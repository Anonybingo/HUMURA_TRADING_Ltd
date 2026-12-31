'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { PendingPlaceholder } from '@/components/ui/pending-placeholder';
import { callApi } from '@/lib/api/client';
import { emailSchema } from '@/lib/schemas/auth';
import type { CaptchaMode } from '@/lib/turnstile';
import { CaptchaField, useCaptcha } from '../forms/captcha-field';
import { FloatingInput } from '../forms/field';
import { useErrorText } from '../forms/use-error-text';
import { useFailure } from './use-failure';

/** "Forgot your password?": emails a link and a code. The answer never says whether an account exists. */
export function ResetRequest({
  initialEmail,
  captchaMode,
  onSent,
  onBack,
}: {
  initialEmail: string;
  captchaMode: CaptchaMode;
  onSent: (email: string) => void;
  onBack: () => void;
}) {
  const locale = useLocale();
  const t = useTranslations('Auth');
  const errorText = useErrorText();
  const captcha = useCaptcha();
  const { show, message } = useFailure();
  const [email, setEmail] = useState(initialEmail);
  const [invalid, setInvalid] = useState(false);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const address = emailSchema.safeParse(email);
    setInvalid(!address.success);
    if (!address.success) return;
    if (captchaMode.kind !== 'off' && !captcha.token) return show({ code: 'captcha' });
    setPending(true);
    show(null);
    const result = await callApi('/api/v1/auth/password/reset', {
      body: { email: address.data, captcha: captcha.token, locale },
    });
    captcha.reset();
    setPending(false);
    if (!result.ok) return show(result);
    onSent(address.data);
  }

  return (
    <form noValidate onSubmit={submit} className="space-y-4">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight">{t('resetTitle')}</h1>
        <p className="mt-2 text-steel-700">{t('resetBody')}</p>
      </div>
      {message ? <Alert variant="error">{message}</Alert> : null}
      <FloatingInput
        label={t('emailAddress')}
        type="email"
        autoComplete="email"
        inputMode="email"
        autoFocus
        value={email}
        onChange={(event) => {
          setEmail(event.target.value);
          setInvalid(false);
        }}
        error={invalid ? errorText('email') : undefined}
      />
      <CaptchaField mode={captchaMode} captcha={captcha} locale={locale} />
      <Button
        type="submit"
        size="lg"
        className="w-full"
        disabled={pending || captchaMode.kind === 'off'}
      >
        {pending ? <PendingPlaceholder inline /> : t('sendReset')}
      </Button>
      <Button type="button" variant="ghost" className="w-full" onClick={onBack}>
        {t('backToSignIn')}
      </Button>
    </form>
  );
}
