'use client';

import { useTranslations } from 'next-intl';
import { useCallback } from 'react';

/** Turns an API error code or a schema message into the sentence to show. */
export function useErrorText() {
  const t = useTranslations('Errors');
  return useCallback(
    (key: string | undefined, retryAfter?: number) => {
      if (!key) return undefined;
      if (key === 'rate_limited' && retryAfter) return t('retryIn', { seconds: retryAfter });
      return t(t.has(key as 'invalid') ? (key as 'invalid') : 'invalid');
    },
    [t],
  );
}
