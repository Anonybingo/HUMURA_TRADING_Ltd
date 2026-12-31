import { Settings as SettingsIcon } from 'lucide-react';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { SignOutButton } from '@/components/auth/sign-out-button';
import { PassActions } from '@/components/pass/pass-actions';
import { PassCard } from '@/components/pass/pass-card';
import { ApplicationTracker } from '@/components/portal/application-tracker';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { displayName, getBusiness, passOf } from '@/lib/dal/account';
import { requirePageSession } from '@/lib/dal/page-session';
import { landingPath } from '@/lib/dal/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Portal');
  return { title: t('title') };
}

export default async function PortalPage({ params }: PageProps<'/[locale]/portal'>) {
  const { locale } = await params;
  setRequestLocale(locale as never);
  const session = await requirePageSession(locale, '/portal');
  // Staff go to the admin area; anyone owing the authenticator step does that first.
  const target = landingPath(session, '/portal');
  if (target !== '/portal') redirect(`/${locale}${target}`);

  const { profile } = session;
  const business = await getBusiness(session);
  const pass = passOf(profile, business);
  const t = await getTranslations('Portal');
  const errors = await getTranslations('Errors');
  const format = await getFormatter();
  const day = (value: string | null) =>
    value ? format.dateTime(new Date(value), { dateStyle: 'long' }) : null;
  const name = profile.full_name?.trim() || displayName(profile, business);

  const footer = (
    <div className="flex flex-wrap items-center gap-2 print:hidden">
      <Button asChild variant="outline">
        <Link href="/portal/settings">
          <SettingsIcon aria-hidden />
          {t('settings')}
        </Link>
      </Button>
      <SignOutButton>{t('signOut')}</SignOutButton>
    </div>
  );

  if (profile.account_status === 'approved') {
    return (
      <div className="mx-auto max-w-4xl px-4 py-8 md:py-12">
        <h1 className="text-3xl font-extrabold tracking-tight print:hidden">
          {t('approvedTitle')}
        </h1>
        {pass ? (
          <div className="mt-6 grid items-start gap-8 md:grid-cols-[20rem_1fr]">
            <PassCard
              name={pass.contactName ?? pass.name}
              business={pass.contactName ? pass.name : undefined}
              tier={pass.tier}
              photoUrl={pass.hasPhoto ? '/api/v1/me/avatar' : null}
              code={pass.customerCode}
              qrPayload={pass.payload}
              approvedOn={day(pass.approvedAt)}
              className="mx-auto"
            />
            <div className="space-y-5">
              <p className="text-lg text-steel-700 print:hidden">{t('hello', { name })}</p>
              <PassActions code={pass.customerCode} qrPayload={pass.payload} />
              {footer}
            </div>
          </div>
        ) : (
          <div className="mt-6 space-y-5">
            <Alert variant="error">{errors('unavailable')}</Alert>
            {footer}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-8 md:py-12">
      {name ? <p className="text-steel-700">{t('hello', { name })}</p> : null}
      <section
        aria-labelledby="status-title"
        className="mt-2 rounded-2xl border border-steel-300 bg-card p-6 md:p-8"
      >
        {profile.account_status === 'incomplete_profile' ? (
          <>
            <h1 id="status-title" className="text-2xl font-extrabold tracking-tight">
              {t('incompleteTitle')}
            </h1>
            <p className="mt-2 text-steel-700">{t('incompleteBody')}</p>
            <Button asChild size="lg" className="mt-6 w-full sm:w-auto">
              <Link href="/portal/onboarding">{t('resume')}</Link>
            </Button>
          </>
        ) : profile.account_status === 'pending_approval' ? (
          <>
            <h1 id="status-title" className="text-2xl font-extrabold tracking-tight">
              {t('pendingTitle')}
            </h1>
            <p className="mt-2 text-steel-700">{t('pendingBody')}</p>
            {profile.onboarding_completed_at ? (
              <p className="mt-1 text-sm text-steel-500">
                {t('pendingSince', { date: day(profile.onboarding_completed_at)! })}
              </p>
            ) : null}
            <div className="my-8">
              <ApplicationTracker />
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button asChild variant="outline">
                <Link href="/portal/confirmation">{t('download')}</Link>
              </Button>
              <Button asChild variant="ghost">
                <Link href="/portal/settings">{t('editContact')}</Link>
              </Button>
            </div>
          </>
        ) : profile.account_status === 'rejected' ? (
          <>
            <h1 id="status-title" className="text-2xl font-extrabold tracking-tight">
              {t('rejectedTitle')}
            </h1>
            {profile.rejection_reason ? (
              <Alert className="mt-4">
                <span className="font-semibold">{t('rejectedReason')}: </span>
                {profile.rejection_reason}
              </Alert>
            ) : null}
            <Button asChild size="lg" className="mt-6 w-full sm:w-auto">
              <Link href="/portal/onboarding">{t('reapply')}</Link>
            </Button>
          </>
        ) : (
          <>
            <h1 id="status-title" className="text-2xl font-extrabold tracking-tight">
              {t('suspendedTitle')}
            </h1>
            <p className="mt-2 text-steel-700">{t('suspendedBody')}</p>
          </>
        )}
      </section>
      <p className="mt-4 text-sm text-steel-700">{t('notYet')}</p>
      <div className="mt-6">{footer}</div>
    </div>
  );
}
