'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { PendingPlaceholder } from '@/components/ui/pending-placeholder';
import { Link } from '@/i18n/navigation';
import { callApi, goTo } from '@/lib/api/client';
import { useFailure } from './use-failure';

/** The button on an emailed link's page. Pressing it (not opening it) uses the one-time token. */
export function ConfirmLink({ tokenHash, type }: { tokenHash: string; type: string }) {
  const locale = useLocale();
  const t = useTranslations('Auth');
  const { show, message } = useFailure();
  const [pending, setPending] = useState(false);
  const [waiting, setWaiting] = useState(false);

  async function confirm() {
    setPending(true);
    show(null);
    const result = await callApi<{ next?: string; pending?: boolean }>('/api/v1/auth/confirm', {
      body: { token_hash: tokenHash, type, locale },
    });
    if (result.ok && result.data.next) return goTo(locale, result.data.next);
    setPending(false);
    if (result.ok) return setWaiting(true);
    show(result);
  }

  if (waiting) return <Alert className="mt-6">{t('confirmPending')}</Alert>;
  return (
    <div className="mt-6 space-y-4">
      {message ? <Alert variant="error">{message}</Alert> : null}
      <Button
        type="button"
        size="lg"
        className="w-full"
        disabled={pending}
        onClick={() => void confirm()}
      >
        {pending ? <PendingPlaceholder inline /> : t('confirmButton')}
      </Button>
      <Button asChild variant="ghost" className="w-full">
        <Link href="/auth">{t('backToSignIn')}</Link>
      </Button>
    </div>
  );
}
