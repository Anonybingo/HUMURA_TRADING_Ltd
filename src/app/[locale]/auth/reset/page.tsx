import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { NewPasswordForm } from '@/components/auth/new-password-form';
import { pageSession, requireSecondStep } from '@/lib/dal/page-session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Auth');
  return { title: t('setPasswordTitle') };
}

export default async function ResetPage({ params }: PageProps<'/[locale]/auth/reset'>) {
  const { locale } = await params;
  setRequestLocale(locale as never);
  const session = await pageSession();
  // Reached from an emailed link or code, which signs the person in first.
  if (!session) redirect(`/${locale}/auth?error=link`);
  requireSecondStep(locale, session, '/auth/reset');
  const t = await getTranslations('Auth');

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <h1 className="text-2xl font-extrabold tracking-tight">{t('setPasswordTitle')}</h1>
      <NewPasswordForm />
    </div>
  );
}
