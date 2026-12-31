'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState } from 'react';
import { useFailure } from '@/components/auth/use-failure';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { PendingPlaceholder } from '@/components/ui/pending-placeholder';
import { callApi } from '@/lib/api/client';

/** Link or unlink Google. The last way to sign in can never be removed. */
export function GoogleAccount({
  identityId,
  email,
  canUnlink,
}: {
  identityId: string | null;
  email: string | null;
  canUnlink: boolean;
}) {
  const locale = useLocale();
  const t = useTranslations('Settings');
  const { show, message } = useFailure();
  const [pending, setPending] = useState(false);

  async function link() {
    setPending(true);
    show(null);
    const result = await callApi<{ url: string }>('/api/v1/me/identities/google', {
      body: { locale },
    });
    if (result.ok) return window.location.assign(result.data.url);
    setPending(false);
    show(result);
  }

  async function unlink() {
    setPending(true);
    show(null);
    const result = await callApi(`/api/v1/me/identities/${identityId}`, { method: 'DELETE' });
    if (result.ok) return window.location.reload();
    setPending(false);
    show(result);
  }

  return (
    <div>
      {message ? (
        <Alert variant="error" className="mb-3">
          {message}
        </Alert>
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-semibold">{t('google')}</p>
          <p className="text-sm text-steel-700">
            {identityId ? (email ?? t('linked')) : t('notLinked')}
          </p>
        </div>
        {identityId ? (
          <span className="flex items-center gap-2">
            <Badge variant="chill">{t('linked')}</Badge>
            {canUnlink ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={pending}
                onClick={() => void unlink()}
              >
                {pending ? <PendingPlaceholder inline /> : t('unlink')}
              </Button>
            ) : null}
          </span>
        ) : (
          <Button type="button" variant="outline" disabled={pending} onClick={() => void link()}>
            {pending ? <PendingPlaceholder inline /> : t('link')}
          </Button>
        )}
      </div>
    </div>
  );
}
