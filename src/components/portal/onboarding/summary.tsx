'use client';

import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';
import { LOCALE_NAMES } from '@/i18n/names';
import type { OnboardingInput } from '@/lib/schemas/onboarding';
import type { Choice } from './business-step';
import { STEP_FIELDS, visibleValues, HIDDEN, type Field } from './fields';

const LABELS: Partial<Record<Field, string>> = {
  full_name: 'fullName',
  phone: 'phone',
  contact_email: 'contactEmail',
  preferred_locale: 'language',
  avatar_path: 'photo',
  trading_name: 'tradingName',
  legal_name: 'legalName',
  entity_type: 'entityType',
  tin_number: 'tin',
  rdb_or_rca_cert_path: 'certificate',
  business_license_path: 'license',
  authorized_rep_name: 'repName',
  authorized_rep_title: 'repTitle',
  district: 'district',
  sector: 'sector',
  cell: 'cell',
  address_landmark: 'landmark',
  operating_hours: 'hours',
  cold_storage_type: 'coldStorage',
  transport_type: 'transport',
  vehicle_plates: 'plates',
  preferred_zone_id: 'zone',
  delivery_window_pref: 'window',
  estimated_weekly_kg: 'weeklyKg',
  preferred_meat_type_ids: 'meats',
  handling_pref: 'handling',
  secondary_phone: 'secondPhone',
  billing_email: 'billingEmail',
};

const FILES: readonly Field[] = ['avatar_path', 'rdb_or_rca_cert_path', 'business_license_path'];

/** Everything about to be sent, with a way back to the step that asked for it. */
export function Summary({
  values,
  zones,
  meats,
  onEdit,
}: {
  values: OnboardingInput;
  zones: readonly Choice[];
  meats: readonly Choice[];
  onEdit: (step: number) => void;
}) {
  const t = useTranslations('Onboarding');
  const pass = useTranslations('Pass');
  const shown = visibleValues(values);
  const tier = shown.buyer_tier;
  const labelKey = (field: Field) => {
    if (field === 'tin_number' && tier === 'retail') return 'tinOptional';
    if (field === 'business_license_path' && tier !== 'hospitality') return 'licenseOptional';
    if (field === 'authorized_rep_name' && tier === 'hospitality') return 'managerName';
    if (field === 'cell' && tier === 'hospitality') return 'cellOptional';
    return LABELS[field] ?? field;
  };

  const display = (field: Field): string => {
    const value = shown[field];
    if (FILES.includes(field)) return value ? t('summary.attached') : t('summary.missing');
    if (
      value === '' ||
      value === undefined ||
      value === null ||
      (Array.isArray(value) && !value.length)
    ) {
      return t('summary.missing');
    }
    switch (field) {
      case 'preferred_locale':
        return LOCALE_NAMES[value as keyof typeof LOCALE_NAMES] ?? String(value);
      case 'entity_type':
        return t(`entity.${value as 'company_ltd'}`);
      case 'cold_storage_type':
        return t(`coldStorage.${value as 'deep_freezer'}`);
      case 'transport_type':
        return t(`transport.${value as 'insulated_van'}`);
      case 'handling_pref':
        return t(`handling.${value as 'any'}`);
      case 'preferred_zone_id':
        return zones.find((zone) => zone.id === value)?.name ?? t('summary.missing');
      case 'preferred_meat_type_ids':
        return meats
          .filter((meat) => (value as string[]).includes(meat.id))
          .map((meat) => meat.name)
          .join(', ');
      default:
        return String(value);
    }
  };

  const section = (step: 1 | 2, title: string) => (
    <section aria-label={title} className="rounded-xl border border-steel-300 bg-card">
      <div className="flex items-center justify-between gap-3 border-b border-steel-200 px-4 py-2">
        <h3 className="font-bold">{title}</h3>
        <Button type="button" variant="ghost" size="sm" onClick={() => onEdit(step)}>
          {t('summary.edit')}
        </Button>
      </div>
      <dl className="divide-y divide-steel-200 px-4">
        {STEP_FIELDS[step]!.filter((field) => !HIDDEN[tier].includes(field)).map((field) => (
          <div key={field} className="grid gap-1 py-2 text-sm sm:grid-cols-[13rem_1fr] sm:gap-4">
            <dt className="text-steel-700">{t(`fields.${labelKey(field) as 'fullName'}`)}</dt>
            <dd className="font-semibold break-words">{display(field)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );

  return (
    <div className="space-y-4">
      <p className="text-sm">
        <span className="font-semibold">{t('steps.type')}: </span>
        {pass(`tiers.${tier}`)}{' '}
        <Button type="button" variant="ghost" size="sm" onClick={() => onEdit(0)}>
          {t('summary.edit')}
        </Button>
      </p>
      {section(1, t('steps.you'))}
      {section(2, t('steps.business'))}
    </div>
  );
}
