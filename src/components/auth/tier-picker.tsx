'use client';

import { Hotel, Store, Warehouse } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useId } from 'react';
import { BUYER_TIERS } from '@/lib/schemas/auth';
import { cn } from '@/lib/utils';
import { FieldError } from '../forms/field';

export const TIER_ICONS = { retail: Store, wholesale: Warehouse, hospitality: Hotel } as const;

/** Buyer type as three tappable cards. `details` adds a sentence under each name (onboarding step 1). */
export function TierPicker({
  legend,
  value,
  onChange,
  details,
  error,
}: {
  legend: string;
  value: string;
  onChange: (tier: (typeof BUYER_TIERS)[number]) => void;
  details?: Record<(typeof BUYER_TIERS)[number], string>;
  error?: string;
}) {
  const t = useTranslations('Pass');
  const name = useId();
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-semibold">{legend}</legend>
      <div className={cn('grid gap-2', details ? 'sm:grid-cols-3' : 'grid-cols-3')}>
        {BUYER_TIERS.map((tier) => {
          const Icon = TIER_ICONS[tier];
          const checked = value === tier;
          return (
            <label
              key={tier}
              className={cn(
                'flex cursor-pointer rounded-lg border bg-card p-3 transition-colors has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring',
                details ? 'gap-3 sm:flex-col' : 'flex-col items-center gap-1 text-center',
                checked ? 'border-crimson-600 bg-crimson-50' : 'border-input hover:bg-ice-100',
              )}
            >
              <input
                type="radio"
                name={name}
                value={tier}
                checked={checked}
                onChange={() => onChange(tier)}
                className="sr-only"
              />
              <Icon
                aria-hidden
                className={cn('size-5 shrink-0', checked ? 'text-crimson-700' : 'text-steel-500')}
              />
              <span>
                <span className="block text-xs font-bold sm:text-sm">{t(`tiers.${tier}`)}</span>
                {details ? (
                  <span className="mt-1 block text-sm text-steel-700">{details[tier]}</span>
                ) : null}
              </span>
            </label>
          );
        })}
      </div>
      <FieldError>{error}</FieldError>
    </fieldset>
  );
}
