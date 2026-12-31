import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { Logo } from '@/components/brand/logo';
import { PrintButton } from '@/components/portal/print-button';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { displayName, getBusiness } from '@/lib/dal/account';
import { requirePageSession } from '@/lib/dal/page-session';
import { landingPath } from '@/lib/dal/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Portal.confirmation');
  return { title: t('title') };
}

/** Proof that an application was received, to keep or print. It is not a pass and carries no code. */
export default async function ConfirmationPage({
  params,
}: PageProps<'/[locale]/portal/confirmation'>) {
  const { locale } = await params;
  setRequestLocale(locale as never);
  const session = await requirePageSession(locale, '/portal');
  const target = landingPath(session, '/portal');
  const { profile } = session;
  if (target !== '/portal' || profile.account_status !== 'pending_approval')
    redirect(`/${locale}${target}`);

  const business = await getBusiness(session);
  const t = await getTranslations('Portal.confirmation');
  const pass = await getTranslations('Pass');
  const format = await getFormatter();
  const sent = profile.onboarding_completed_at;
  const tier = profile.requested_buyer_tier;
  const rows = [
    [
      t('submitted'),
      sent ? format.dateTime(new Date(sent), { dateStyle: 'long', timeStyle: 'short' }) : null,
    ],
    [t('business'), displayName(profile, business)],
    [t('buyerType'), tier ? pass(`tiers.${tier}`) : null],
    [t('contact'), [profile.full_name, profile.phone, profile.email].filter(Boolean).join(', ')],
    [t('reference'), profile.id.slice(0, 8).toUpperCase()],
  ] as const;

  return (
    <div className="mx-auto max-w-xl px-4 py-8 md:py-12">
      <article className="rounded-2xl border border-steel-300 bg-card p-6 md:p-8 print:border-0 print:p-0">
        <Logo />
        <h1 className="mt-6 text-2xl font-extrabold tracking-tight">{t('title')}</h1>
        <p className="mt-2 text-steel-700">{t('intro')}</p>
        <dl className="mt-6 divide-y divide-steel-200 border-y border-steel-200">
          {rows.map(([label, value]) =>
            value ? (
              <div key={label} className="grid grid-cols-[9rem_1fr] gap-4 py-2 text-sm">
                <dt className="font-semibold text-steel-700">{label}</dt>
                <dd className="break-words">{value}</dd>
              </div>
            ) : null,
          )}
        </dl>
        <p className="mt-6 rounded-lg border border-crimson-600 px-4 py-3 text-sm font-semibold text-crimson-800">
          {t('notPass')}
        </p>
      </article>
      <div className="mt-6 flex flex-col gap-2 sm:flex-row print:hidden">
        <PrintButton label={t('print')} />
        <Button asChild variant="ghost">
          <Link href="/portal">{t('back')}</Link>
        </Button>
      </div>
    </div>
  );
}
