import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { SignOutButton } from '@/components/auth/sign-out-button';
import { DeliverySettings } from '@/components/portal/settings/delivery-settings';
import { EmailSettings } from '@/components/portal/settings/email-settings';
import { GoogleAccount } from '@/components/portal/settings/google-account';
import { LanguageSettings } from '@/components/portal/settings/language-settings';
import { PhoneSettings } from '@/components/portal/settings/phone-settings';
import { SettingsSection } from '@/components/portal/settings/section';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import {
  getBusiness,
  getOnboardingOptions,
  onboardingDefaults,
  type Choice,
} from '@/lib/dal/account';
import { oneParam, requirePageSession, requireSecondStep } from '@/lib/dal/page-session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Settings');
  return { title: t('title') };
}

export default async function SettingsPage({
  params,
  searchParams,
}: PageProps<'/[locale]/portal/settings'>) {
  const { locale } = await params;
  setRequestLocale(locale as never);
  const session = await requirePageSession(locale, '/portal/settings');
  requireSecondStep(locale, session, '/portal/settings');

  const { profile, user } = session;
  const query = await searchParams;
  const t = await getTranslations('Settings');
  const identities = user.identities ?? [];
  const google = identities.find((identity) => identity.provider === 'google') ?? null;
  const isClient = profile.role === 'client';
  const approvedTier =
    isClient && profile.account_status === 'approved' ? profile.buyer_tier : null;

  const delivery = approvedTier
    ? await Promise.all([getBusiness(session), getOnboardingOptions(session)]).then(
        ([business, options]) => {
          const named = (list: Choice[]) =>
            list.map((item) => ({ id: item.id, name: item[`name_${locale as AppLocale}`] }));
          return {
            defaults: { ...onboardingDefaults(session, business), buyer_tier: approvedTier },
            zones: named(options.zones),
            meats: named(options.meats),
          };
        },
      )
    : null;

  const notice =
    oneParam(query.notice) === 'confirm-other'
      ? t('noticeConfirmOther')
      : oneParam(query.error) === 'identity'
        ? t('errorIdentity')
        : oneParam(query.error) === 'link'
          ? t('errorLink')
          : null;

  return (
    <div className="mx-auto max-w-2xl px-4 py-8 md:py-12">
      <Button asChild variant="ghost" size="sm" className="-ml-3">
        <Link href={isClient ? '/portal' : '/admin'}>
          <ArrowLeft aria-hidden />
          {t('back')}
        </Link>
      </Button>
      <h1 className="mt-2 text-3xl font-extrabold tracking-tight">{t('title')}</h1>
      {notice ? (
        <Alert className="mt-4" variant={oneParam(query.notice) ? 'info' : 'error'}>
          {notice}
        </Alert>
      ) : null}

      <div className="mt-6 space-y-6">
        <SettingsSection title={t('signInMethods')}>
          <div className="divide-y divide-steel-200 [&>*]:py-3 [&>*:first-child]:pt-0 [&>*:last-child]:pb-0">
            <GoogleAccount
              identityId={google?.identity_id ?? null}
              email={(google?.identity_data?.email as string | undefined) ?? null}
              canUnlink={identities.length > 1}
            />
            <EmailSettings email={user.email || null} pendingEmail={user.new_email ?? null} />
            <PhoneSettings phone={user.phone ? `+${user.phone.replace(/^\+/, '')}` : null} />
            {user.email ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-semibold">{t('password')}</p>
                  <p className="text-sm text-steel-700">{t('passwordBody')}</p>
                </div>
                <Button asChild variant="outline">
                  <Link href="/auth/reset">{t('changePassword')}</Link>
                </Button>
              </div>
            ) : null}
          </div>
        </SettingsSection>

        <SettingsSection title={t('language')}>
          <LanguageSettings current={profile.preferred_locale} />
        </SettingsSection>

        {delivery && approvedTier ? (
          <>
            <SettingsSection title={t('delivery')}>
              <DeliverySettings tier={approvedTier} {...delivery} />
            </SettingsSection>
            <SettingsSection title={t('business')}>
              <p className="text-sm text-steel-700">{t('businessBody')}</p>
              <Button asChild variant="outline">
                <Link href={{ pathname: '/portal/onboarding', query: { review: '1' } }}>
                  {t('changeBusiness')}
                </Link>
              </Button>
            </SettingsSection>
          </>
        ) : null}

        <SettingsSection title={t('sessions')}>
          <div className="flex flex-wrap gap-2">
            <SignOutButton variant="outline">{t('signOutLocal')}</SignOutButton>
            <SignOutButton variant="outline" scope="global">
              {t('signOutAll')}
            </SignOutButton>
          </div>
        </SettingsSection>
      </div>
    </div>
  );
}
