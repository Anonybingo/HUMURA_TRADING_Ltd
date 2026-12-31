'use client';

import { useTranslations } from 'next-intl';
import { useState, type FormEvent } from 'react';
import { useFailure } from '@/components/auth/use-failure';
import { SelectField } from '@/components/forms/field';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { PendingPlaceholder } from '@/components/ui/pending-placeholder';
import { LOCALE_NAMES } from '@/i18n/names';
import { callApi, goTo } from '@/lib/api/client';
import { LOCALES } from '@/lib/schemas/auth';

/** The language for messages to this account; saving also switches the page to it. */
export function LanguageSettings({ current }: { current: (typeof LOCALES)[number] }) {
  const t = useTranslations('Settings');
  const { show, message } = useFailure();
  const [value, setValue] = useState(current);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    show(null);
    const result = await callApi('/api/v1/me/locale', { method: 'PATCH', body: { locale: value } });
    if (result.ok) return goTo(value, '/portal/settings');
    setPending(false);
    show(result);
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      {message ? <Alert variant="error">{message}</Alert> : null}
      <SelectField
        label={t('language')}
        value={value}
        onChange={(e) => setValue(e.target.value as typeof value)}
      >
        {LOCALES.map((locale) => (
          <option key={locale} value={locale}>
            {LOCALE_NAMES[locale]}
          </option>
        ))}
      </SelectField>
      <Button type="submit" variant="outline" disabled={pending}>
        {pending ? <PendingPlaceholder inline /> : t('save')}
      </Button>
    </form>
  );
}
