import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { OnboardingWizard } from '@/components/portal/onboarding/wizard';
import {
  getBusiness,
  getOnboardingOptions,
  onboardingDefaults,
  type Choice,
} from '@/lib/dal/account';
import { oneParam, requirePageSession } from '@/lib/dal/page-session';
import { landingPath } from '@/lib/dal/session';
import type { AppLocale } from '@/i18n/routing';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Onboarding');
  return { title: t('title') };
}

export default async function OnboardingPage({
  params,
  searchParams,
}: PageProps<'/[locale]/portal/onboarding'>) {
  const { locale } = await params;
  setRequestLocale(locale as never);
  const session = await requirePageSession(locale, '/portal/onboarding');
  const target = landingPath(session, '/portal/onboarding');
  if (target !== '/portal/onboarding') redirect(`/${locale}${target}`);

  const { profile } = session;
  const review =
    profile.account_status === 'approved' && oneParam((await searchParams).review) === '1';
  if (!review && !['incomplete_profile', 'rejected'].includes(profile.account_status))
    redirect(`/${locale}/portal`);

  const [business, options] = await Promise.all([
    getBusiness(session),
    getOnboardingOptions(session),
  ]);
  const named = (list: Choice[]) =>
    list.map((item) => ({ id: item.id, name: item[`name_${locale as AppLocale}`] }));

  return (
    <OnboardingWizard
      mode={review ? 'review' : 'apply'}
      userId={profile.id}
      defaults={onboardingDefaults(session, business)}
      needsPhone={!profile.phone}
      needsEmail={!profile.email}
      zones={named(options.zones)}
      meats={named(options.meats)}
      rejectionReason={profile.account_status === 'rejected' ? profile.rejection_reason : null}
    />
  );
}
