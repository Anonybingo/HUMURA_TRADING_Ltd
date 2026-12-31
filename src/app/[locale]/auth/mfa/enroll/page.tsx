import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { MfaEnroll } from '@/components/auth/mfa-enroll';
import { SignOutButton } from '@/components/auth/sign-out-button';
import { safeNextPath } from '@/lib/auth/redirect';
import { oneParam, requirePageSession } from '@/lib/dal/page-session';
import { isActiveStaff, landingPath } from '@/lib/dal/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Auth');
  return { title: t('mfaEnrollTitle') };
}

export default async function MfaEnrollPage({
  params,
  searchParams,
}: PageProps<'/[locale]/auth/mfa/enroll'>) {
  const { locale } = await params;
  setRequestLocale(locale as never);
  const next = safeNextPath(oneParam((await searchParams).next));
  const session = await requirePageSession(locale, next ?? '/admin');
  if (session.hasTotp || !isActiveStaff(session.profile))
    redirect(`/${locale}${landingPath(session, next)}`);
  const t = await getTranslations('Auth');

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <h1 className="text-2xl font-extrabold tracking-tight">{t('mfaEnrollTitle')}</h1>
      <p className="mt-2 text-steel-700">{t('mfaEnrollBody')}</p>
      <MfaEnroll next={next} />
      <div className="mt-6 text-center">
        <SignOutButton>{t('signOut')}</SignOutButton>
      </div>
    </div>
  );
}
