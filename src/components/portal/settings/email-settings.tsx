'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { useFailure } from '@/components/auth/use-failure';
import { FloatingInput } from '@/components/forms/field';
import { useErrorText } from '@/components/forms/use-error-text';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { PendingPlaceholder } from '@/components/ui/pending-placeholder';
import { callApi } from '@/lib/api/client';
import { emailSchema } from '@/lib/schemas/auth';

/** Changes the sign-in email; Supabase sends a confirmation link before anything changes. */
export function EmailSettings({
  email,
  pendingEmail,
}: {
  email: string | null;
  pendingEmail: string | null;
}) {
  const locale = useLocale();
  const t = useTranslations('Settings');
  const errorText = useErrorText();
  const { show, message } = useFailure();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [sent, setSent] = useState(false);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const address = emailSchema.safeParse(value);
    setInvalid(!address.success);
    if (!address.success) return;
    setPending(true);
    show(null);
    const result = await callApi('/api/v1/me/email', { body: { email: address.data, locale } });
    setPending(false);
    if (!result.ok) return show(result);
    setSent(true);
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-semibold">{t('email')}</p>
          <p className="text-sm text-steel-700">{email ?? t('noEmail')}</p>
        </div>
        {open ? null : (
          <Button type="button" variant="outline" onClick={() => setOpen(true)}>
            {email ? t('changeEmail') : t('addEmail')}
          </Button>
        )}
      </div>
      {pendingEmail && !open ? (
        <Alert className="mt-3">
          {pendingEmail}. {t('emailSent')}
        </Alert>
      ) : null}
      {open ? (
        sent ? (
          <Alert className="mt-3">{t('emailSent')}</Alert>
        ) : (
          <form noValidate onSubmit={submit} className="mt-3 space-y-3">
            {message ? <Alert variant="error">{message}</Alert> : null}
            <FloatingInput
              label={t('newEmail')}
              type="email"
              autoComplete="email"
              autoFocus
              value={value}
              onChange={(event) => {
                setValue(event.target.value);
                setInvalid(false);
              }}
              error={invalid ? errorText('email') : undefined}
            />
            <Button type="submit" disabled={pending}>
              {pending ? <PendingPlaceholder inline /> : t('sendEmail')}
            </Button>
          </form>
        )
      ) : null}
    </div>
  );
}
