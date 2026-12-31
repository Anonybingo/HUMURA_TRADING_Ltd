'use client';

import { useId, useState } from 'react';
import { cn } from '@/lib/utils';
import { FieldError } from './field';

/**
 * Six boxes drawn over one real input, so paste and the phone's one-time-code autofill work and a
 * screen reader meets a single labelled field.
 */
export function OtpInput({
  label,
  value,
  onChange,
  error,
  autoFocus,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  autoFocus?: boolean;
  disabled?: boolean;
}) {
  const id = useId();
  const [focused, setFocused] = useState(false);
  const active = Math.min(value.length, 5);
  const digits = (text: string) => text.replace(/\D/g, '').slice(0, 6);

  return (
    <div>
      <label htmlFor={id} className="mb-2 block text-sm font-semibold">
        {label}
      </label>
      <div className="relative">
        <div aria-hidden className="grid grid-cols-6 gap-2">
          {Array.from({ length: 6 }, (_, index) => (
            <span
              key={index}
              className={cn(
                'flex h-14 items-center justify-center rounded-lg border bg-card font-mono text-2xl font-semibold',
                error ? 'border-crimson-600' : 'border-input',
                focused && index === active && 'border-crimson-600 outline-2 outline-ring/40',
              )}
            >
              {value[index] ?? ''}
            </span>
          ))}
        </div>
        <input
          id={id}
          value={value}
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus={autoFocus}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
          onChange={(event) => onChange(digits(event.target.value))}
          onPaste={(event) => {
            const pasted = digits(event.clipboardData.getData('text'));
            if (pasted.length === 6) {
              event.preventDefault();
              onChange(pasted);
            }
          }}
          onFocus={(event) => {
            setFocused(true);
            const end = event.target.value.length;
            event.target.setSelectionRange(end, end);
          }}
          onBlur={() => setFocused(false)}
          className="absolute inset-0 size-full cursor-text text-base opacity-0"
        />
      </div>
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </div>
  );
}
