'use client';

import { useId, type ComponentProps, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function FieldError({ id, children }: { id?: string; children?: ReactNode }) {
  if (!children) return null;
  return (
    <p id={id} className="mt-1 text-sm font-medium text-crimson-700">
      {children}
    </p>
  );
}

type FieldProps = { label: ReactNode; error?: string; hint?: ReactNode };

function describedBy(id: string, error?: string, hint?: ReactNode) {
  return [error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(' ') || undefined;
}

const BOX =
  'w-full rounded-lg border border-input bg-card px-3 text-base text-foreground transition-[border-color] focus:border-steel-700 focus:outline-2 focus:outline-offset-1 focus:outline-ring/60 disabled:opacity-60 aria-invalid:border-crimson-600';
const FLOATED = 'pointer-events-none absolute top-1.5 left-3 text-xs font-semibold text-steel-500';

function Below({ id, error, hint }: { id: string; error?: string; hint?: ReactNode }) {
  return (
    <>
      {hint ? (
        <p id={`${id}-hint`} className="mt-1 text-sm text-steel-700">
          {hint}
        </p>
      ) : null}
      <FieldError id={`${id}-error`}>{error}</FieldError>
    </>
  );
}

/** A floating-label input: the label sits inside the box until the field has focus or a value. */
export function FloatingInput({
  label,
  error,
  hint,
  trailing,
  id,
  className,
  ...props
}: FieldProps & ComponentProps<'input'> & { trailing?: ReactNode }) {
  const auto = useId();
  const inputId = id ?? auto;
  return (
    <div className={className}>
      <div className="relative">
        <input
          id={inputId}
          placeholder=" "
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(inputId, error, hint)}
          className={cn(BOX, 'peer h-14 pt-5 pb-1', trailing ? 'pr-12' : null)}
          {...props}
        />
        <label
          htmlFor={inputId}
          className={cn(
            FLOATED,
            'transition-all peer-placeholder-shown:top-4 peer-placeholder-shown:text-base peer-placeholder-shown:font-normal peer-focus:top-1.5 peer-focus:text-xs peer-focus:font-semibold',
          )}
        >
          {label}
        </label>
        {trailing ? (
          <div className="absolute inset-y-0 right-1 flex items-center">{trailing}</div>
        ) : null}
      </div>
      <Below id={inputId} error={error} hint={hint} />
    </div>
  );
}

/** A native select (the phone's own picker) styled like the floating inputs. */
export function SelectField({
  label,
  error,
  hint,
  id,
  className,
  children,
  ...props
}: FieldProps & ComponentProps<'select'>) {
  const auto = useId();
  const inputId = id ?? auto;
  return (
    <div className={className}>
      <div className="relative">
        <select
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(inputId, error, hint)}
          className={cn(BOX, 'h-14 appearance-auto pt-4')}
          {...props}
        >
          {children}
        </select>
        <label htmlFor={inputId} className={FLOATED}>
          {label}
        </label>
      </div>
      <Below id={inputId} error={error} hint={hint} />
    </div>
  );
}

export function TextAreaField({
  label,
  error,
  hint,
  id,
  className,
  ...props
}: FieldProps & ComponentProps<'textarea'>) {
  const auto = useId();
  const inputId = id ?? auto;
  return (
    <div className={className}>
      <label htmlFor={inputId} className="mb-1 block text-sm font-semibold">
        {label}
      </label>
      <textarea
        id={inputId}
        rows={3}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(inputId, error, hint)}
        className={cn(BOX, 'py-2')}
        {...props}
      />
      <Below id={inputId} error={error} hint={hint} />
    </div>
  );
}

export function CheckboxField({
  label,
  error,
  id,
  className,
  ...props
}: Omit<FieldProps, 'hint'> & Omit<ComponentProps<'input'>, 'type'>) {
  const auto = useId();
  const inputId = id ?? auto;
  return (
    <div className={className}>
      <div className="flex items-start gap-3">
        <input
          id={inputId}
          type="checkbox"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${inputId}-error` : undefined}
          className="mt-0.5 size-5 shrink-0 accent-crimson-600"
          {...props}
        />
        <label htmlFor={inputId} className="text-sm leading-relaxed">
          {label}
        </label>
      </div>
      <FieldError id={`${inputId}-error`}>{error}</FieldError>
    </div>
  );
}
