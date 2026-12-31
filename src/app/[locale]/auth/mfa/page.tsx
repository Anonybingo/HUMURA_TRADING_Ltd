import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { MfaChallenge } from '@/components/auth/mfa-challenge';
import { SignOutButton } from '@/components/auth/sign-out-button';
import { safeNextPath } from '@/lib/auth/redirect';
import { oneParam, requirePageSession } from '@/lib/dal/page-session';
import { landingPath } from '@/lib/dal/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Auth');
  return { title: t('mfaTitle') };
}

export default async function MfaPage({ params, searchParams }: PageProps<'/[locale]/auth/mfa'>) {
  const { locale } = await params;
  setRequestLocale(locale as never);
  const next = safeNextPath(oneParam((await searchParams).next));
  const session = await requirePageSession(locale, next ?? '/portal');
  const factor = session.user.factors?.find(
    (item) => item.factor_type === 'totp' && item.status === 'verified',
  );
  if (session.aal === 'aal2' || !factor) redirect(`/${locale}${landingPath(session, next)}`);
  const t = await getTranslations('Auth');

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <h1 className="text-2xl font-extrabold tracking-tight">{t('mfaTitle')}</h1>
      <p className="mt-2 mb-6 text-steel-700">{t('mfaBody')}</p>
      <MfaChallenge factorId={factor.id} next={next} submitLabel={t('verifyCode')} />
      <div className="mt-6 text-center">
        <SignOutButton>{t('signOut')}</SignOutButton>
      </div>
    </div>
  );
}
