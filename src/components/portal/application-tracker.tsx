import { Check, Hourglass } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { cn } from '@/lib/utils';

/** Sent, being checked, decision: a real sequence, drawn like the factory's overhead rail. */
export function ApplicationTracker() {
  const t = useTranslations('Portal.tracker');
  const steps = [
    { key: 'submitted', state: 'done' },
    { key: 'review', state: 'current' },
    { key: 'decision', state: 'next' },
  ] as const;
  return (
    <ol aria-label={t('label')} className="relative grid grid-cols-3">
      <span aria-hidden className="absolute top-4 right-[16.6%] left-[16.6%] h-0.5 bg-steel-300" />
      <span aria-hidden className="absolute top-4 left-[16.6%] h-0.5 w-1/3 bg-crimson-600" />
      {steps.map(({ key, state }) => (
        <li
          key={key}
          aria-current={state === 'current' ? 'step' : undefined}
          className="relative flex flex-col items-center gap-2 text-center"
        >
          <span
            aria-hidden
            className={cn(
              'flex size-8 items-center justify-center rounded-full border-2 bg-card',
              state === 'done' && 'border-crimson-600 bg-crimson-600 text-white',
              state === 'current' && 'border-crimson-600 text-crimson-700',
              state === 'next' && 'border-steel-300 text-steel-300',
            )}
          >
            {state === 'done' ? <Check className="size-4" /> : null}
            {state === 'current' ? <Hourglass className="size-4" /> : null}
          </span>
          <span className={cn('text-sm font-semibold', state === 'next' && 'text-steel-500')}>
            {t(key)}
          </span>
        </li>
      ))}
    </ol>
  );
}
