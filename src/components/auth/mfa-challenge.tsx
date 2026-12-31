'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { PendingPlaceholder } from '@/components/ui/pending-placeholder';
import { callApi, goTo } from '@/lib/api/client';
import { OtpInput } from '../forms/otp-input';
import { useFailure } from './use-failure';

/** Six digits from an authenticator app, sent as soon as the last one is typed. */
export function MfaChallenge({
  factorId,
  next,
  submitLabel,
}: {
  factorId: string;
  next: string | null;
  submitLabel: string;
}) {
  const locale = useLocale();
  const t = useTranslations('Auth');
  const { show, message } = useFailure();
  const [code, setCode] = useState('');
  const [pending, setPending] = useState(false);

  async function verify(value: string) {
    if (pending || value.length !== 6) return;
    setPending(true);
    show(null);
    const result = await callApi<{ next: string }>('/api/v1/auth/mfa/verify', {
      body: { factor_id: factorId, code: value, next: next ?? undefined, locale },
    });
    if (result.ok) return goTo(locale, result.data.next);
    setPending(false);
    setCode('');
    show(result);
  }

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void verify(code);
      }}
      className="space-y-4"
    >
      {message ? <Alert variant="error">{message}</Alert> : null}
      <OtpInput
        label={t('codeLabel')}
        value={code}
        onChange={(value) => {
          setCode(value);
          if (value.length === 6) void verify(value);
        }}
        autoFocus
        disabled={pending}
      />
      <Button type="submit" size="lg" className="w-full" disabled={pending || code.length !== 6}>
        {pending ? <PendingPlaceholder inline /> : submitLabel}
      </Button>
    </form>
  );
}
