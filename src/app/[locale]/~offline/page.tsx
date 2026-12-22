import { WifiOff } from 'lucide-react';
import type { Metadata } from 'next';
import type { Locale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { RetryButton } from '@/components/offline/retry-button';

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function OfflinePage({ params }: PageProps<'/[locale]/~offline'>) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  const t = await getTranslations('Offline');

  return (
    <div className="mx-auto max-w-xl px-4 py-24 text-center">
      <WifiOff aria-hidden="true" className="mx-auto size-12 text-steel-500" />
      <h1 className="mt-4 text-3xl font-extrabold">{t('title')}</h1>
      <p className="mt-3 mb-6 text-steel-700">{t('body')}</p>
      <RetryButton label={t('retry')} />
    </div>
  );
}
