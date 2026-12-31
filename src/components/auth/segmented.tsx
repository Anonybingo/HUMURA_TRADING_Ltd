'use client';

import { motion, useReducedMotion } from 'motion/react';
import { useId } from 'react';
import { cn } from '@/lib/utils';

/** Two choices with a pill that slides to the chosen one. Behaves as a radio group. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  variant = 'solid',
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: React.ReactNode }[];
  onChange: (value: T) => void;
  variant?: 'solid' | 'underline';
}) {
  const id = useId();
  const reduced = useReducedMotion();
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn(
        'grid grid-flow-col auto-cols-fr',
        variant === 'solid'
          ? 'rounded-xl border border-steel-300 bg-ice-100 p-1'
          : 'border-b border-steel-300',
      )}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <label
            key={option.value}
            className={cn(
              'relative flex min-h-11 cursor-pointer items-center justify-center gap-2 px-3 text-sm font-bold',
              'has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring',
              variant === 'solid' && 'rounded-lg',
              selected ? 'text-ink' : 'text-steel-500 hover:text-ink',
            )}
          >
            <input
              type="radio"
              name={id}
              value={option.value}
              checked={selected}
              onChange={() => onChange(option.value)}
              className="sr-only"
            />
            {selected ? (
              <motion.span
                aria-hidden
                layoutId={id}
                transition={
                  reduced ? { duration: 0 } : { type: 'spring', stiffness: 500, damping: 38 }
                }
                className={cn(
                  'absolute',
                  variant === 'solid'
                    ? 'inset-0 rounded-lg bg-card shadow-sm'
                    : 'inset-x-0 -bottom-px h-0.5 bg-crimson-600',
                )}
              />
            ) : null}
            <span className="relative flex items-center gap-2">{option.label}</span>
          </label>
        );
      })}
    </div>
  );
}
