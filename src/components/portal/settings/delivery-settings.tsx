'use client';

import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { useFailure } from '@/components/auth/use-failure';
import { BusinessStep, type Choice } from '@/components/portal/onboarding/business-step';
import { visibleValues, type Field } from '@/components/portal/onboarding/fields';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { PendingPlaceholder } from '@/components/ui/pending-placeholder';
import { callApi } from '@/lib/api/client';
import { zodResolver } from '@/lib/forms/zod-resolver';
import type { BuyerTier } from '@/lib/schemas/auth';
import {
  deliveryDetailsSchema,
  type OnboardingInput,
  type OnboardingValues,
} from '@/lib/schemas/onboarding';

/** Changes to these go back for checking, so they live on the business form instead. */
const IDENTITY: readonly Field[] = [
  'legal_name',
  'trading_name',
  'entity_type',
  'tin_number',
  'rdb_or_rca_cert_path',
  'business_license_path',
  'authorized_rep_name',
  'authorized_rep_title',
];

/** Address, receiving window, weekly volume and the like: saved at once, no new review. */
export function DeliverySettings({
  tier,
  defaults,
  zones,
  meats,
}: {
  tier: BuyerTier;
  defaults: OnboardingInput;
  zones: readonly Choice[];
  meats: readonly Choice[];
}) {
  const t = useTranslations('Settings');
  const { show, message } = useFailure<OnboardingInput>();
  const [saved, setSaved] = useState(false);
  const [pending, setPending] = useState(false);
  // This schema checks the delivery questions and ignores the rest of the form's fields.
  const resolve = zodResolver(
    deliveryDetailsSchema(tier) as unknown as z.ZodType<OnboardingValues, OnboardingInput>,
  );
  const form = useForm<OnboardingInput, unknown, OnboardingValues>({
    defaultValues: defaults,
    resolver: (values, context, options) => resolve(visibleValues(values), context, options),
  });

  const send = (event: FormEvent) =>
    form.handleSubmit(async () => {
      setPending(true);
      setSaved(false);
      show(null);
      const result = await callApi('/api/v1/me/delivery', {
        method: 'PATCH',
        body: visibleValues(form.getValues()),
      });
      setPending(false);
      if (!result.ok) return show(result);
      setSaved(true);
    })(event);

  return (
    <form noValidate onSubmit={send} className="space-y-4">
      {message ? <Alert variant="error">{message}</Alert> : null}
      <BusinessStep form={form} tier={tier} zones={zones} meats={meats} omit={IDENTITY} />
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? <PendingPlaceholder inline /> : t('save')}
        </Button>
        <span role="status" className="text-sm font-semibold text-verdict-verified">
          {saved ? t('saved') : ''}
        </span>
      </div>
    </form>
  );
}
