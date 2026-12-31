'use client';

import { MotionConfig } from 'motion/react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@/lib/forms/zod-resolver';
import type { CaptchaMode } from '@/lib/turnstile';
import { CodeStep } from './code-step';
import { CredentialsForm } from './credentials-form';
import { ResetRequest } from './reset-request';
import { StudioPanel } from './studio-panel';
import {
  EMPTY_VALUES,
  studioSchema,
  type CodeTarget,
  type Method,
  type Mode,
  type StudioValues,
} from './studio-values';

type View = { step: 'credentials' } | { step: 'code'; target: CodeTarget } | { step: 'reset' };

export function AuthStudio({
  captchaMode,
  next,
  initialMode,
  problem,
}: {
  captchaMode: CaptchaMode;
  next: string | null;
  initialMode: Mode;
  problem: 'oauth' | 'link' | 'unavailable' | null;
}) {
  const t = useTranslations('Auth');
  const pass = useTranslations('Pass');
  const [mode, setMode] = useState<Mode>(initialMode);
  const [method, setMethod] = useState<Method>('email');
  const [view, setView] = useState<View>({ step: 'credentials' });
  const form = useForm<StudioValues>({
    defaultValues: EMPTY_VALUES,
    resolver: zodResolver(studioSchema(mode, method)),
  });
  const [name, business, tier] = useWatch({
    control: form.control,
    name: ['full_name', 'business_name', 'buyer_tier'],
  });
  const problems = {
    oauth: 'errorOauth',
    link: 'errorLink',
    unavailable: 'errorUnavailable',
  } as const;

  const switchTo = (nextMode: Mode, nextMethod: Method) => {
    form.clearErrors();
    setMode(nextMode);
    setMethod(nextMethod);
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="mx-auto grid max-w-6xl items-start gap-8 px-4 py-6 lg:grid-cols-[1.05fr_1fr] lg:gap-12 lg:py-10">
        <aside aria-label={pass('previewLabel')} className="order-2 lg:order-1 lg:self-stretch">
          <StudioPanel name={name} business={business} tier={tier} />
        </aside>
        <div className="order-1 mx-auto w-full max-w-md lg:order-2">
          {view.step === 'credentials' ? (
            <CredentialsForm
              form={form}
              mode={mode}
              method={method}
              onMode={(value) => switchTo(value, method)}
              onMethod={(value) => switchTo(mode, value)}
              captchaMode={captchaMode}
              next={next}
              problem={problem ? t(problems[problem]) : undefined}
              onCode={(target) => setView({ step: 'code', target })}
              onForgot={() => setView({ step: 'reset' })}
            />
          ) : view.step === 'code' ? (
            <CodeStep
              target={view.target}
              captchaMode={captchaMode}
              next={next}
              onBack={() => setView({ step: 'credentials' })}
            />
          ) : (
            <ResetRequest
              initialEmail={form.getValues('email')}
              captchaMode={captchaMode}
              onSent={(email) =>
                setView({ step: 'code', target: { kind: 'recovery', value: email, wait: 60 } })
              }
              onBack={() => setView({ step: 'credentials' })}
            />
          )}
        </div>
      </div>
    </MotionConfig>
  );
}
