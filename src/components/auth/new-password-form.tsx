'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { PendingPlaceholder } from '@/components/ui/pending-placeholder';
import { callApi, goTo } from '@/lib/api/client';
import { passwordSchema } from '@/lib/schemas/auth';
import { PasswordField } from '../forms/password-field';
import { useErrorText } from '../forms/use-error-text';
import { useFailure } from './use-failure';

/** Sets a new password for the signed-in (or recovering) account and signs other devices out. */
export function NewPasswordForm() {
  const locale = useLocale();
  const t = useTranslations('Auth');
  const errorText = useErrorText();
  const { show, message, failure } = useFailure();
  const [password, setPassword] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const ok = passwordSchema.safeParse(password).success;
    setInvalid(!ok);
    if (!ok) return;
    setPending(true);
    show(null);
    const result = await callApi<{ next: string }>('/api/v1/auth/password/update', {
      body: { password, locale },
    });
    if (result.ok) return goTo(locale, result.data.next);
    setPending(false);
    if (result.code === 'mfa_required') return goTo(locale, '/auth/mfa?next=%2Fauth%2Freset');
    show(result);
  }

  const fieldError = invalid ? 'password' : failure?.fields?.password;
  return (
    <form noValidate onSubmit={submit} className="mt-6 space-y-4">
      {message ? <Alert variant="error">{message}</Alert> : null}
      <PasswordField
        label={t('newPassword')}
        autoComplete="new-password"
        autoFocus
        controlled
        value={password}
        onChange={(event) => {
          setPassword(event.target.value);
          setInvalid(false);
        }}
        error={errorText(fieldError)}
      />
      <Button type="submit" size="lg" className="w-full" disabled={pending}>
        {pending ? <PendingPlaceholder inline /> : t('savePassword')}
      </Button>
    </form>
  );
}
