'use client';

import { useTranslations } from 'next-intl';
import { Controller, type UseFormReturn } from 'react-hook-form';
import { CheckboxField, FieldError, FloatingInput, SelectField } from '@/components/forms/field';
import { useErrorText } from '@/components/forms/use-error-text';
import type { BuyerTier } from '@/lib/schemas/auth';
import {
  COLD_STORAGE,
  ENTITY_TYPES,
  HANDLING,
  TRANSPORT,
  type OnboardingInput,
  type OnboardingValues,
} from '@/lib/schemas/onboarding';
import { HIDDEN, type Field } from './fields';
import { UploadField } from './upload-field';

export type Choice = { id: string; name: string };
type Form = UseFormReturn<OnboardingInput, unknown, OnboardingValues>;

/** The questions for one kind of buyer. Fields the type does not need are not asked. */
export function BusinessStep({
  form,
  tier,
  zones,
  meats,
  omit = [],
}: {
  form: Form;
  tier: BuyerTier;
  zones: readonly Choice[];
  meats: readonly Choice[];
  /** Questions to leave out altogether (account settings asks only about delivery). */
  omit?: readonly Field[];
}) {
  const t = useTranslations('Onboarding');
  const errorText = useErrorText();
  const { errors } = form.formState;
  const shows = (field: Field) => !HIDDEN[tier].includes(field) && !omit.includes(field);
  const error = (field: Field) => errorText(errors[field]?.message as string | undefined);
  const text = (
    field: Field,
    label: string,
    props: React.ComponentProps<typeof FloatingInput> | object = {},
  ) =>
    shows(field) ? (
      <FloatingInput label={label} error={error(field)} {...props} {...form.register(field)} />
    ) : null;
  const file = (field: 'rdb_or_rca_cert_path' | 'business_license_path', label: string) =>
    shows(field) ? (
      <Controller
        control={form.control}
        name={field}
        render={({ field: input }) => (
          <UploadField
            kind="document"
            label={label}
            value={input.value ?? ''}
            onChange={(path) => input.onChange(path)}
            error={errors[field]?.message}
          />
        )}
      />
    ) : null;

  return (
    <div className="space-y-4">
      {text('legal_name', t('fields.legalName'), { autoComplete: 'organization' })}
      {text(
        'trading_name',
        t('fields.tradingName'),
        tier === 'wholesale' ? {} : { autoComplete: 'organization' },
      )}
      {shows('entity_type') ? (
        <SelectField
          label={t('fields.entityType')}
          error={error('entity_type')}
          {...form.register('entity_type')}
        >
          <option value="">{t('fields.choose')}</option>
          {ENTITY_TYPES.map((value) => (
            <option key={value} value={value}>
              {t(`entity.${value}`)}
            </option>
          ))}
        </SelectField>
      ) : null}
      {text('tin_number', tier === 'retail' ? t('fields.tinOptional') : t('fields.tin'), {
        inputMode: 'numeric',
        maxLength: 9,
        autoComplete: 'off',
      })}
      {file('rdb_or_rca_cert_path', t('fields.certificate'))}
      {file(
        'business_license_path',
        tier === 'hospitality' ? t('fields.license') : t('fields.licenseOptional'),
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        {text(
          'authorized_rep_name',
          tier === 'hospitality' ? t('fields.managerName') : t('fields.repName'),
        )}
        {text('authorized_rep_title', t('fields.repTitle'))}
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        {text('district', t('fields.district'), { autoComplete: 'address-level2' })}
        {text('sector', t('fields.sector'), { autoComplete: 'address-level3' })}
        {text('cell', tier === 'hospitality' ? t('fields.cellOptional') : t('fields.cell'))}
      </div>
      {text('address_landmark', t('fields.landmark'), { autoComplete: 'street-address' })}
      {text('operating_hours', t('fields.hours'))}
      {shows('cold_storage_type') ? (
        <SelectField
          label={t('fields.coldStorage')}
          error={error('cold_storage_type')}
          {...form.register('cold_storage_type')}
        >
          <option value="">{t('fields.choose')}</option>
          {COLD_STORAGE.map((value) => (
            <option key={value} value={value}>
              {t(`coldStorage.${value}`)}
            </option>
          ))}
        </SelectField>
      ) : null}
      {shows('transport_type') ? (
        <SelectField
          label={t('fields.transport')}
          error={error('transport_type')}
          {...form.register('transport_type')}
        >
          <option value="">{t('fields.choose')}</option>
          {TRANSPORT.map((value) => (
            <option key={value} value={value}>
              {t(`transport.${value}`)}
            </option>
          ))}
        </SelectField>
      ) : null}
      {text('vehicle_plates', t('fields.plates'), {
        hint: t('fields.platesHint'),
        autoCapitalize: 'characters',
      })}
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          label={t('fields.zone')}
          error={error('preferred_zone_id')}
          {...form.register('preferred_zone_id')}
        >
          <option value="">{t('fields.zoneLater')}</option>
          {zones.map((zone) => (
            <option key={zone.id} value={zone.id}>
              {zone.name}
            </option>
          ))}
        </SelectField>
        <FloatingInput
          label={t('fields.weeklyKg')}
          type="number"
          inputMode="decimal"
          min={1}
          error={error('estimated_weekly_kg')}
          {...form.register('estimated_weekly_kg')}
        />
      </div>
      {text('delivery_window_pref', t('fields.window'), { hint: t('fields.windowHint') })}
      <Controller
        control={form.control}
        name="preferred_meat_type_ids"
        render={({ field }) => (
          <fieldset>
            <legend className="mb-2 text-sm font-semibold">{t('fields.meats')}</legend>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {meats.map((meat) => (
                <CheckboxField
                  key={meat.id}
                  label={meat.name}
                  checked={(field.value ?? []).includes(meat.id)}
                  onChange={(event) =>
                    field.onChange(
                      event.target.checked
                        ? [...(field.value ?? []), meat.id]
                        : (field.value ?? []).filter((id) => id !== meat.id),
                    )
                  }
                />
              ))}
            </div>
            <FieldError>{error('preferred_meat_type_ids')}</FieldError>
          </fieldset>
        )}
      />
      <SelectField
        label={t('fields.handling')}
        error={error('handling_pref')}
        {...form.register('handling_pref')}
      >
        {HANDLING.map((value) => (
          <option key={value} value={value}>
            {t(`handling.${value}`)}
          </option>
        ))}
      </SelectField>
      <div className="grid gap-4 sm:grid-cols-2">
        {text('secondary_phone', t('fields.secondPhone'), { type: 'tel', inputMode: 'tel' })}
        {text('billing_email', t('fields.billingEmail'), { type: 'email', inputMode: 'email' })}
      </div>
    </div>
  );
}
