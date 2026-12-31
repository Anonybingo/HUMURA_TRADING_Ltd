'use client';

import { useState } from 'react';
import type { FieldPath, FieldValues, UseFormSetError } from 'react-hook-form';
import { useErrorText } from '../forms/use-error-text';

/** A refused API call, or a problem found in the browser (`code` is an `Errors` key). */
export type Failure = { code: string; fields?: Record<string, string>; retryAfter?: number };

/** Keeps the last refused request: a banner sentence, plus messages for the fields it names. */
export function useFailure<Values extends FieldValues>(setError?: UseFormSetError<Values>) {
  const [failure, setFailure] = useState<Failure | null>(null);
  const errorText = useErrorText();
  const show = (next: Failure | null) => {
    setFailure(next);
    if (!next?.fields || !setError) return;
    for (const [field, key] of Object.entries(next.fields))
      setError(field as FieldPath<Values>, { message: key });
  };
  return {
    failure,
    show,
    message: failure ? errorText(failure.code, failure.retryAfter) : undefined,
  };
}
