'use client';

import { Eye, EyeOff } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState, type ComponentProps } from 'react';
import { PASSWORD_MIN, passwordStrength } from '@/lib/auth/password';
import { cn } from '@/lib/utils';
import { FloatingInput } from './field';

const LEVELS = ['short', 'weak', 'fair', 'good', 'strong'] as const;
const COLORS = [
  'bg-crimson-600',
  'bg-crimson-600',
  'bg-verdict-pending',
  'bg-verdict-verified',
  'bg-verdict-verified',
];

/** Password box with show/hide and, when `value` is given, a strength meter. */
export function PasswordField({
  label,
  error,
  value,
  controlled = false,
  ...props
}: Omit<ComponentProps<typeof FloatingInput>, 'type' | 'value' | 'trailing'> & {
  value?: string;
  controlled?: boolean;
}) {
  const t = useTranslations('Auth');
  const [visible, setVisible] = useState(false);
  const score = value === undefined ? 0 : passwordStrength(value);
  const level = value !== undefined && value.length < PASSWORD_MIN ? 0 : score;

  return (
    <div>
      <FloatingInput
        {...props}
        label={label}
        error={error}
        // Controlled only when the caller owns the value; react-hook-form leaves the input to itself.
        {...(controlled ? { value: value ?? '' } : null)}
        type={visible ? 'text' : 'password'}
        trailing={
          <button
            type="button"
            aria-label={visible ? t('hidePassword') : t('showPassword')}
            aria-pressed={visible}
            onClick={() => setVisible((current) => !current)}
            className="flex size-10 items-center justify-center rounded-md text-steel-500 hover:text-ink focus-visible:outline-2 focus-visible:outline-ring"
          >
            {visible ? (
              <EyeOff aria-hidden className="size-5" />
            ) : (
              <Eye aria-hidden className="size-5" />
            )}
          </button>
        }
      />
      {value === undefined ? null : (
        <div className="mt-2">
          <div aria-hidden className="grid grid-cols-4 gap-1">
            {[1, 2, 3, 4].map((step) => (
              <span
                key={step}
                className={cn(
                  'h-1.5 rounded-full transition-colors',
                  value && step <= Math.max(1, level) ? COLORS[level] : 'bg-steel-200',
                )}
              />
            ))}
          </div>
          <p className="mt-1 text-xs text-steel-700" aria-live="polite">
            {value ? (
              <>
                <span className="sr-only">{t('strengthLabel')}: </span>
                {t(`strength.${LEVELS[level]!}`)}
              </>
            ) : (
              t('passwordRule', { min: PASSWORD_MIN })
            )}
          </p>
        </div>
      )}
    </div>
  );
}
