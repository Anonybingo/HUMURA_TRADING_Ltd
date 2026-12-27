'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useEffect } from 'react';
import { rememberPlace, resumePlace } from '@/components/site/keep-place';
import { Link, usePathname } from '@/i18n/navigation';
import { routing, type AppLocale } from '@/i18n/routing';
import { cn } from '@/lib/utils';

const NAMES: Record<AppLocale, string> = {
  en: 'English',
  rw: 'Ikinyarwanda',
  fr: 'Français',
};

export function LanguageSwitcher() {
  const active = useLocale();
  const pathname = usePathname();
  const t = useTranslations('LanguageSwitcher');

  useEffect(() => resumePlace(window), []);

  return (
    <nav aria-label={t('label')}>
      <ul className="flex rounded-md border bg-card p-0.5">
        {routing.locales.map((locale) => (
          <li key={locale}>
            <Link
              href={pathname}
              locale={locale}
              // Changing language keeps the reader's place (and never replays an earlier #anchor).
              // `rememberPlace` covers the cases where Next scrolls anyway.
              scroll={false}
              onClick={(event) => {
                const newTab =
                  event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey;
                if (locale !== active && !newTab) rememberPlace(window);
              }}
              hrefLang={locale}
              lang={locale}
              aria-label={NAMES[locale]}
              aria-current={locale === active ? 'true' : undefined}
              className={cn(
                'block min-w-9 rounded px-2 py-1.5 text-center font-mono text-xs font-semibold uppercase focus-visible:outline-2 focus-visible:outline-ring',
                locale === active ? 'bg-ink text-white' : 'text-steel-700 hover:bg-ice-100',
              )}
            >
              {locale}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
