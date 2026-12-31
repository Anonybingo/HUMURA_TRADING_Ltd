'use client';

import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useFailure } from '@/components/auth/use-failure';
import { CheckboxField, SelectField, TextAreaField } from '@/components/forms/field';
import { useErrorText } from '@/components/forms/use-error-text';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { PendingPlaceholder } from '@/components/ui/pending-placeholder';
import { callApi } from '@/lib/api/client';
import { BUYER_TIERS, type BuyerTier } from '@/lib/schemas/auth';

/** What to confirm before approving each kind of buyer. */
const CHECKS = {
  retail: ['phone', 'shop', 'cold'],
  wholesale: ['cert', 'tin', 'rep', 'transport'],
  hospitality: ['license', 'tin', 'window'],
} as const;

type Status = 'incomplete_profile' | 'pending_approval' | 'approved' | 'rejected' | 'suspended';
type Result = { status: unknown; customerCode?: string };

/** Approve (with a checklist), reject, suspend or reactivate. The database checks the state again. */
export function DecisionPanel({
  id,
  status,
  tier,
}: {
  id: string;
  status: Status;
  tier: BuyerTier;
}) {
  const t = useTranslations('Admin');
  const pass = useTranslations('Pass');
  const errorText = useErrorText();
  const router = useRouter();
  const { show, message, failure } = useFailure();
  const [verified, setVerified] = useState<BuyerTier>(tier);
  const [ticked, setTicked] = useState<readonly string[]>([]);
  const [asking, setAsking] = useState<'reject' | 'suspend' | null>(null);
  const [reason, setReason] = useState('');
  const [done, setDone] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const checks = CHECKS[verified];
  const complete = checks.every((check) => ticked.includes(`${verified}.${check}`));

  async function decide(body: Record<string, unknown>) {
    setPending(true);
    show(null);
    setDone(null);
    const result = await callApi<Result>(`/api/v1/admin/applications/${id}/decision`, { body });
    setPending(false);
    if (!result.ok) return show(result);
    setAsking(null);
    setReason('');
    setDone(
      result.data.customerCode ? t('approved', { code: result.data.customerCode }) : t('done'),
    );
    router.refresh();
  }

  const needsDocs =
    failure?.code === 'invalid_input' &&
    ['tin_number', 'rdb_or_rca_cert_path', 'business_license_path'].some(
      (field) => field in (failure.fields ?? {}),
    );
  const toggle = (key: string, on: boolean) =>
    setTicked((current) => (on ? [...current, key] : current.filter((item) => item !== key)));

  return (
    <div className="space-y-4">
      {done ? <Alert>{done}</Alert> : null}
      {message ? <Alert variant="error">{needsDocs ? t('tierNeedsDocs') : message}</Alert> : null}

      {status === 'pending_approval' && !asking ? (
        <>
          <SelectField
            label={t('verifiedType')}
            value={verified}
            onChange={(event) => setVerified(event.target.value as BuyerTier)}
          >
            {BUYER_TIERS.map((value) => (
              <option key={value} value={value}>
                {pass(`tiers.${value}`)}
              </option>
            ))}
          </SelectField>
          <fieldset className="space-y-3">
            <legend className="mb-2 text-sm font-semibold">{t('checklist')}</legend>
            {checks.map((check) => (
              <CheckboxField
                key={`${verified}.${check}`}
                label={t(`checks.${verified}.${check}` as 'checks.retail.phone')}
                checked={ticked.includes(`${verified}.${check}`)}
                onChange={(event) => toggle(`${verified}.${check}`, event.target.checked)}
              />
            ))}
          </fieldset>
          <Button
            type="button"
            size="lg"
            className="w-full"
            disabled={pending || !complete}
            aria-describedby="approve-hint"
            onClick={() => void decide({ action: 'approve', tier: verified })}
          >
            {pending ? <PendingPlaceholder inline /> : t('approve')}
          </Button>
          <p id="approve-hint" className="text-sm text-steel-700">
            {complete ? null : t('approveHint')}
          </p>
        </>
      ) : null}

      {asking ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void decide({ action: asking, reason });
          }}
          className="space-y-3"
        >
          <TextAreaField
            label={t('reason')}
            value={reason}
            autoFocus
            minLength={3}
            maxLength={500}
            required
            onChange={(event) => setReason(event.target.value)}
            error={errorText(failure?.fields?.reason)}
          />
          <div className="flex flex-wrap gap-2">
            <Button
              type="submit"
              variant="destructive"
              disabled={pending || reason.trim().length < 3}
            >
              {pending ? (
                <PendingPlaceholder inline />
              ) : asking === 'reject' ? (
                t('confirmReject')
              ) : (
                t('confirmSuspend')
              )}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setAsking(null)}>
              {t('cancel')}
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap gap-2">
          {status === 'pending_approval' ? (
            <Button type="button" variant="outline" onClick={() => setAsking('reject')}>
              {t('reject')}
            </Button>
          ) : null}
          {status === 'pending_approval' || status === 'approved' ? (
            <Button type="button" variant="outline" onClick={() => setAsking('suspend')}>
              {t('suspend')}
            </Button>
          ) : null}
          {status === 'suspended' ? (
            <Button
              type="button"
              disabled={pending}
              onClick={() => void decide({ action: 'reactivate' })}
            >
              {pending ? <PendingPlaceholder inline /> : t('reactivate')}
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}
