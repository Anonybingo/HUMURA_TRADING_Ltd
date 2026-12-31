import type { Metadata } from 'next';
import type { Locale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { PRIVACY_NOTICE_VERSION } from '@/lib/privacy';

const SECTIONS = [
  'collect',
  'use',
  'share',
  'storage',
  'keep',
  'rights',
  'contact',
  'pass',
] as const;

export async function generateMetadata({
  params,
}: PageProps<'/[locale]/privacy'>): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale: locale as Locale, namespace: 'Privacy' });
  return { title: t('title') };
}

export default async function PrivacyPage({ params }: PageProps<'/[locale]/privacy'>) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  const t = await getTranslations('Privacy');

  return (
    <article className="mx-auto max-w-2xl px-4 py-12">
      <h1 className="text-3xl font-extrabold tracking-tight">{t('title')}</h1>
      <p className="mt-2 text-sm text-steel-500">
        {t('version', { version: PRIVACY_NOTICE_VERSION })}
      </p>
      <p className="mt-6 leading-relaxed">{t('intro')}</p>
      {SECTIONS.map((section) => (
        <section key={section} className="mt-8">
          <h2 className="text-lg font-bold">{t(`${section}Title`)}</h2>
          <p className="mt-2 leading-relaxed text-steel-700">{t(section)}</p>
        </section>
      ))}
    </article>
  );
}
