'use client';

import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useLocale, useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { Controller, useWatch, type UseFormReturn } from 'react-hook-form';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { PendingPlaceholder } from '@/components/ui/pending-placeholder';
import { Link } from '@/i18n/navigation';
import { callApi, goTo } from '@/lib/api/client';
import type { CaptchaMode } from '@/lib/turnstile';
import { CaptchaField, useCaptcha } from '../forms/captcha-field';
import { FloatingInput } from '../forms/field';
import { PasswordField } from '../forms/password-field';
import { useErrorText } from '../forms/use-error-text';
import { MagneticButton } from './magnetic-button';
import { Segmented } from './segmented';
import type { CodeTarget, Method, Mode, StudioValues } from './studio-values';
import { TierPicker } from './tier-picker';
import { useFailure } from './use-failure';

/** Sign in or create an account, by email and password or by a code sent to a phone. */
export function CredentialsForm({
  form,
  mode,
  method,
  onMode,
  onMethod,
  captchaMode,
  next,
  problem,
  onCode,
  onForgot,
}: {
  form: UseFormReturn<StudioValues>;
  mode: Mode;
  method: Method;
  onMode: (mode: Mode) => void;
  onMethod: (method: Method) => void;
  captchaMode: CaptchaMode;
  next: string | null;
  /** A sentence about why the person was sent here (a failed link or Google sign-in). */
  problem?: string;
  onCode: (target: CodeTarget) => void;
  onForgot: () => void;
}) {
  const locale = useLocale();
  const t = useTranslations('Auth');
  const errorText = useErrorText();
  const reduced = useReducedMotion();
  const captcha = useCaptcha();
  const { show, message } = useFailure(form.setError);
  const [pending, setPending] = useState(false);
  const password = useWatch({ control: form.control, name: 'password' });
  const signup = mode === 'signup';
  const { errors } = form.formState;
  const googleHref = `/api/v1/auth/google?locale=${locale}&next=${encodeURIComponent(next ?? '/portal')}`;

  const submit = form.handleSubmit(async () => {
    const values = form.getValues();
    if (captchaMode.kind !== 'off' && !captcha.token) return show({ code: 'captcha' });
    setPending(true);
    show(null);
    const email = values.email.trim().toLowerCase();
    const details = signup
      ? {
          full_name: values.full_name,
          business_name: values.business_name.trim() || undefined,
          buyer_tier: values.buyer_tier || undefined,
        }
      : {};

    if (method === 'phone') {
      const result = await callApi<{ phone: string; resendAfter: number }>(
        '/api/v1/auth/phone/start',
        {
          body: { ...details, phone: values.phone, captcha: captcha.token, locale },
        },
      );
      captcha.reset();
      setPending(false);
      if (!result.ok) return show(result);
      return onCode({ kind: 'phone', value: result.data.phone, wait: result.data.resendAfter });
    }

    const result = await callApi<{ next?: string }>(
      `/api/v1/auth/${signup ? 'sign-up' : 'sign-in'}`,
      {
        body: {
          ...details,
          email,
          password: values.password,
          captcha: captcha.token,
          next: signup ? undefined : (next ?? undefined),
          locale,
        },
      },
    );
    captcha.reset();
    // Keep the button busy while the next page loads.
    if (result.ok && result.data.next) return goTo(locale, result.data.next);
    setPending(false);
    if (result.ok) return onCode({ kind: 'signup', value: email, wait: 60 });
    if (result.code === 'email_not_confirmed') {
      return onCode({ kind: 'signup', value: email, wait: 0, unconfirmed: true });
    }
    show(result);
  });

  const grow = {
    initial: { height: 0, opacity: 0 },
    animate: { height: 'auto', opacity: 1 },
    exit: { height: 0, opacity: 0 },
    transition: reduced
      ? { duration: 0 }
      : { type: 'spring' as const, stiffness: 320, damping: 34 },
  };

  return (
    <div>
      <h1 className="text-2xl font-extrabold tracking-tight md:text-3xl">
        {signup ? t('signUpTitle') : t('signInTitle')}
      </h1>
      <div className="mt-5 space-y-4">
        <Segmented
          label={t('modeLabel')}
          value={mode}
          onChange={onMode}
          options={[
            { value: 'signin', label: t('signIn') },
            { value: 'signup', label: t('signUp') },
          ]}
        />
        <Segmented
          label={t('methodLabel')}
          variant="underline"
          value={method}
          onChange={onMethod}
          options={[
            { value: 'email', label: t('email') },
            { value: 'phone', label: t('phone') },
          ]}
        />
      </div>

      {captchaMode.kind === 'off' ? (
        <Alert className="mt-4">{t('closed')}</Alert>
      ) : message || problem ? (
        <Alert variant="error" className="mt-4">
          {message ?? problem}
        </Alert>
      ) : null}

      <form noValidate onSubmit={submit} className="mt-4">
        <AnimatePresence initial={false}>
          {signup ? (
            <motion.div key="details" {...grow} className="-mx-1 overflow-hidden px-1">
              <div className="space-y-4 pb-4">
                <FloatingInput
                  label={t('fullName')}
                  autoComplete="name"
                  error={errorText(errors.full_name?.message)}
                  {...form.register('full_name')}
                />
                <FloatingInput
                  label={t('businessName')}
                  autoComplete="organization"
                  error={errorText(errors.business_name?.message)}
                  {...form.register('business_name')}
                />
                <Controller
                  control={form.control}
                  name="buyer_tier"
                  render={({ field }) => (
                    <TierPicker
                      legend={t('buyerType')}
                      value={field.value}
                      onChange={field.onChange}
                    />
                  )}
                />
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>

        <div className="space-y-4">
          {method === 'email' ? (
            <>
              <FloatingInput
                label={t('emailAddress')}
                type="email"
                inputMode="email"
                autoComplete={signup ? 'email' : 'username'}
                error={errorText(errors.email?.message)}
                {...form.register('email')}
              />
              <PasswordField
                label={t('password')}
                autoComplete={signup ? 'new-password' : 'current-password'}
                value={signup ? password : undefined}
                error={errorText(errors.password?.message)}
                {...form.register('password')}
              />
              {signup ? null : (
                <button
                  type="button"
                  onClick={onForgot}
                  className="-mt-2 rounded text-sm font-semibold text-crimson-700 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
                >
                  {t('forgot')}
                </button>
              )}
            </>
          ) : (
            <FloatingInput
              label={t('phoneNumber')}
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              hint={t('phoneHint')}
              error={errorText(errors.phone?.message)}
              {...form.register('phone')}
            />
          )}

          <CaptchaField mode={captchaMode} captcha={captcha} locale={locale} />

          <MagneticButton
            type="submit"
            className="w-full"
            disabled={pending || captchaMode.kind === 'off'}
          >
            {pending ? (
              <PendingPlaceholder inline />
            ) : method === 'phone' ? (
              t('sendCode')
            ) : signup ? (
              t('signUp')
            ) : (
              t('signIn')
            )}
          </MagneticButton>
        </div>
      </form>

      <Divider>{t('or')}</Divider>
      <Button asChild variant="outline" size="lg" className="w-full">
        <a href={googleHref}>{t('google')}</a>
      </Button>
      <p className="mt-6 text-center text-sm">
        <Link
          href="/privacy"
          className="font-semibold text-steel-700 underline underline-offset-4 hover:text-ink"
        >
          {t('privacyNotice')}
        </Link>
      </p>
    </div>
  );
}

function Divider({ children }: { children: ReactNode }) {
  return (
    <div className="my-4 flex items-center gap-3 text-sm text-steel-500">
      <span aria-hidden className="h-px flex-1 bg-steel-300" />
      {children}
      <span aria-hidden className="h-px flex-1 bg-steel-300" />
    </div>
  );
}
