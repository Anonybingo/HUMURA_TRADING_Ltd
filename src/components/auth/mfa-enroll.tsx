'use client';

import { useTranslations } from 'next-intl';
import { QRCodeSVG } from 'qrcode.react';
import { useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { PendingPlaceholder } from '@/components/ui/pending-placeholder';
import { callApi } from '@/lib/api/client';
import { MfaChallenge } from './mfa-challenge';
import { useFailure } from './use-failure';

type Factor = { factorId: string; uri: string; secret: string };

/** Sets up an authenticator app: the QR code is drawn here, so the secret never touches a third party. */
export function MfaEnroll({ next }: { next: string | null }) {
  const t = useTranslations('Auth');
  const { show, message } = useFailure();
  const [factor, setFactor] = useState<Factor | null>(null);
  const [pending, setPending] = useState(false);

  async function start() {
    setPending(true);
    show(null);
    const result = await callApi<Factor>('/api/v1/auth/mfa/enroll', { body: {} });
    setPending(false);
    if (!result.ok) return show(result);
    setFactor(result.data);
  }

  if (!factor) {
    return (
      <div className="mt-6 space-y-4">
        {message ? <Alert variant="error">{message}</Alert> : null}
        <Button
          type="button"
          size="lg"
          className="w-full"
          disabled={pending}
          onClick={() => void start()}
        >
          {pending ? <PendingPlaceholder inline /> : t('mfaStart')}
        </Button>
      </div>
    );
  }
  return (
    <div className="mt-6 space-y-5">
      <div className="flex justify-center rounded-xl border border-steel-300 bg-white p-4">
        <QRCodeSVG value={factor.uri} level="M" size={196} marginSize={2} title={t('mfaQrAlt')} />
      </div>
      <div>
        <p className="text-sm font-semibold">{t('mfaSecret')}</p>
        <p data-mfa-secret className="mt-1 font-mono text-sm break-all select-all">
          {factor.secret.replace(/(.{4})(?=.)/g, '$1 ')}
        </p>
      </div>
      <MfaChallenge factorId={factor.factorId} next={next} submitLabel={t('mfaConfirm')} />
    </div>
  );
}
