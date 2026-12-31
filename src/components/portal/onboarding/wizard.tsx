'use client';

import { motion, useReducedMotion } from 'motion/react';
import { useLocale, useTranslations } from 'next-intl';
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { TierPicker } from '@/components/auth/tier-picker';
import { useFailure } from '@/components/auth/use-failure';
import { CheckboxField, FloatingInput, SelectField } from '@/components/forms/field';
import { useErrorText } from '@/components/forms/use-error-text';
import { PassCard } from '@/components/pass/pass-card';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { PendingPlaceholder } from '@/components/ui/pending-placeholder';
import { LOCALE_NAMES } from '@/i18n/names';
import { Link } from '@/i18n/navigation';
import { callApi, goTo } from '@/lib/api/client';
import { zodResolver } from '@/lib/forms/zod-resolver';
import { LOCALES } from '@/lib/schemas/auth';
import {
  onboardingSchema,
  type OnboardingInput,
  type OnboardingValues,
} from '@/lib/schemas/onboarding';
import { cn } from '@/lib/utils';
import { BusinessStep, type Choice } from './business-step';
import { STEP_FIELDS, clearDraft, readDraft, stepOf, visibleValues, writeDraft } from './fields';
import { Summary } from './summary';
import { UploadField } from './upload-field';

const STEPS = ['type', 'you', 'business', 'check'] as const;

/** The business application, in four steps. The pass on the side fills in as it goes. */
export function OnboardingWizard({
  mode,
  userId,
  defaults,
  needsPhone,
  needsEmail,
  zones,
  meats,
  rejectionReason,
}: {
  /** `review`: an approved client changing business details, which needs checking again. */
  mode: 'apply' | 'review';
  userId: string;
  defaults: OnboardingInput;
  needsPhone: boolean;
  needsEmail: boolean;
  zones: readonly Choice[];
  meats: readonly Choice[];
  rejectionReason: string | null;
}) {
  const locale = useLocale();
  const t = useTranslations('Onboarding');
  const errorText = useErrorText();
  const reduced = useReducedMotion();
  const draftKey = `humura.onboarding.${mode}.${userId}`;
  const resolve = useMemo(
    () => zodResolver(onboardingSchema({ needsPhone, needsEmail })),
    [needsPhone, needsEmail],
  );
  const form = useForm<OnboardingInput, unknown, OnboardingValues>({
    defaultValues: defaults,
    resolver: (values, context, options) => resolve(visibleValues(values), context, options),
  });
  const { errors } = form.formState;
  const { show, message } = useFailure(form.setError);
  const [step, setStep] = useState(0);
  const [restored, setRestored] = useState(false);
  const [pending, setPending] = useState(false);
  const [photo, setPhoto] = useState<string | null>(null);
  const ready = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const values = useWatch({ control: form.control }) as OnboardingInput;
  const tier = values.buyer_tier;

  // What was typed before a reload comes back (never the TIN or the documents).
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const draft = readDraft(draftKey);
      if (draft) {
        form.reset({ ...defaults, ...draft.values }, { keepDefaultValues: true });
        setStep(Math.max(0, Math.min(draft.step, STEPS.length - 1)));
        setRestored(true);
      }
      ready.current = true;
    });
    return () => cancelAnimationFrame(frame);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on arrival
  }, []);

  useEffect(() => {
    if (ready.current) writeDraft(draftKey, step, values);
  }, [draftKey, step, values]);

  useEffect(() => () => void (photo && URL.revokeObjectURL(photo)), [photo]);

  // Each step is checked with `trigger`, which alone never re-checks while the person types: a message
  // would stay under a field they had already corrected until the next press of Continue.
  useEffect(
    () =>
      form.subscribe({
        formState: { values: true },
        callback: ({ name, type }) => {
          const field = name as keyof OnboardingInput;
          // Only edits: the check itself reports here too, and must not start another one.
          if (type === 'change' && form.getFieldState(field).error) void form.trigger(field);
        },
      }),
    [form],
  );

  const go = (next: number) => {
    setStep(next);
    requestAnimationFrame(() => heading.current?.focus());
  };

  // Built when pressed: `go` reaches for a ref, which must not happen while rendering.
  const send = (event: FormEvent) =>
    form.handleSubmit(
      async () => {
        setPending(true);
        show(null);
        const result = await callApi<{ next: string }>(
          mode === 'review' ? '/api/v1/me/review' : '/api/v1/onboarding',
          {
            body: visibleValues(form.getValues()),
          },
        );
        if (result.ok) {
          clearDraft(draftKey);
          return goTo(locale, result.data.next);
        }
        setPending(false);
        show(result);
        const target = stepOf(Object.keys(result.fields ?? {})[0] ?? '');
        if (target >= 0) go(target);
      },
      (invalid) => {
        const target = stepOf(Object.keys(invalid)[0] ?? '');
        if (target >= 0 && target !== step) go(target);
      },
    )(event);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (step === STEPS.length - 1) return send(event);
    if (await form.trigger([...STEP_FIELDS[step]!], { shouldFocus: true })) go(step + 1);
  }

  const savedPhoto =
    values.avatar_path && values.avatar_path === defaults.avatar_path ? '/api/v1/me/avatar' : null;
  const error = (field: keyof OnboardingInput) =>
    errorText(errors[field]?.message as string | undefined);

  return (
    <div className="mx-auto grid max-w-5xl items-start gap-8 px-4 py-8 lg:grid-cols-[1fr_20rem] lg:gap-12">
      <div>
        <h1 className="text-2xl font-extrabold tracking-tight md:text-3xl">
          {mode === 'review' ? t('reviewTitle') : t('title')}
        </h1>
        {mode === 'review' ? <Alert className="mt-4">{t('reviewWarning')}</Alert> : null}
        {rejectionReason ? (
          <Alert variant="error" className="mt-4">
            {rejectionReason}
          </Alert>
        ) : null}
        {restored ? <Alert className="mt-4">{t('restored')}</Alert> : null}

        <ol className="mt-6 grid grid-cols-4 gap-2">
          {STEPS.map((key, index) => (
            <li key={key} aria-current={index === step ? 'step' : undefined}>
              <span
                aria-hidden
                className={cn(
                  'block h-1.5 rounded-full',
                  index <= step ? 'bg-crimson-600' : 'bg-steel-200',
                )}
              />
              <span
                className={cn(
                  'mt-1 hidden text-xs font-semibold sm:block',
                  index === step ? 'text-ink' : 'text-steel-500',
                )}
              >
                {t(`steps.${key}`)}
              </span>
            </li>
          ))}
        </ol>

        <form noValidate onSubmit={submit} className="mt-6">
          <motion.div
            key={step}
            initial={reduced ? false : { opacity: 0, x: 16 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.2 }}
          >
            <p className="text-sm text-steel-500">
              {t('step', { current: step + 1, total: STEPS.length })}
            </p>
            <h2 ref={heading} tabIndex={-1} className="mb-4 text-xl font-bold outline-none">
              {t(`steps.${STEPS[step]!}`)}
            </h2>
            {message ? (
              <Alert variant="error" className="mb-4">
                {message}
              </Alert>
            ) : null}

            {step === 0 ? (
              <Controller
                control={form.control}
                name="buyer_tier"
                render={({ field }) => (
                  <TierPicker
                    legend={t('steps.type')}
                    value={field.value}
                    onChange={field.onChange}
                    details={{
                      retail: t('types.retail'),
                      wholesale: t('types.wholesale'),
                      hospitality: t('types.hospitality'),
                    }}
                    error={error('buyer_tier')}
                  />
                )}
              />
            ) : null}

            {step === 1 ? (
              <div className="space-y-4">
                <FloatingInput
                  label={t('fields.fullName')}
                  autoComplete="name"
                  error={error('full_name')}
                  {...form.register('full_name')}
                />
                <FloatingInput
                  label={t('fields.phone')}
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  error={error('phone')}
                  readOnly={!needsPhone}
                  {...form.register('phone')}
                />
                <FloatingInput
                  label={t('fields.contactEmail')}
                  type="email"
                  inputMode="email"
                  autoComplete="email"
                  error={error('contact_email')}
                  readOnly={!needsEmail}
                  {...form.register('contact_email')}
                />
                <SelectField label={t('fields.language')} {...form.register('preferred_locale')}>
                  {LOCALES.map((value) => (
                    <option key={value} value={value}>
                      {LOCALE_NAMES[value]}
                    </option>
                  ))}
                </SelectField>
                <Controller
                  control={form.control}
                  name="avatar_path"
                  render={({ field }) => (
                    <UploadField
                      kind="photo"
                      label={t('fields.photo')}
                      hint={t('fields.photoHint')}
                      value={field.value ?? ''}
                      removable={field.value !== defaults.avatar_path}
                      error={errors.avatar_path?.message}
                      onChange={(path, preview) => {
                        field.onChange(path);
                        setPhoto(preview ? URL.createObjectURL(preview) : null);
                      }}
                    />
                  )}
                />
              </div>
            ) : null}

            {step === 2 ? (
              <BusinessStep form={form} tier={tier} zones={zones} meats={meats} />
            ) : null}

            {step === 3 ? (
              <div className="space-y-4">
                <Summary values={values} zones={zones} meats={meats} onEdit={go} />
                <CheckboxField
                  label={t.rich('consent', {
                    link: (chunks) => (
                      <Link
                        href="/privacy"
                        target="_blank"
                        className="font-semibold text-crimson-700 underline"
                      >
                        {chunks}
                      </Link>
                    ),
                  })}
                  error={error('consent')}
                  {...form.register('consent')}
                />
                <p className="text-sm text-steel-700">{t('explain')}</p>
              </div>
            ) : null}
          </motion.div>

          <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
            {step > 0 ? (
              <Button type="button" variant="ghost" onClick={() => go(step - 1)}>
                {t('back')}
              </Button>
            ) : (
              <span />
            )}
            <Button type="submit" size="lg" disabled={pending}>
              {pending ? (
                <PendingPlaceholder inline />
              ) : step === STEPS.length - 1 ? (
                t('submit')
              ) : (
                t('next')
              )}
            </Button>
          </div>
        </form>
      </div>

      <aside className="lg:sticky lg:top-20">
        <PassCard
          preview
          name={values.full_name}
          business={values.trading_name || values.legal_name}
          tier={tier}
          photoUrl={photo ?? savedPhoto}
          className="mx-auto"
        />
      </aside>
    </div>
  );
}
