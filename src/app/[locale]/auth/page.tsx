import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { AuthStudio } from '@/components/auth/auth-studio';
import { safeNextPath } from '@/lib/auth/redirect';
import { currentCaptchaMode } from '@/lib/captcha.server';
import { oneParam, pageSession } from '@/lib/dal/page-session';
import { landingPath } from '@/lib/dal/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Auth');
  return { title: t('signInTitle') };
}

const PROBLEMS = ['oauth', 'link', 'unavailable'] as const;

export default async function AuthPage({ params, searchParams }: PageProps<'/[locale]/auth'>) {
  const { locale } = await params;
  setRequestLocale(locale as never);
  const query = await searchParams;
  const next = safeNextPath(oneParam(query.next));

  const session = await pageSession();
  if (session) redirect(`/${locale}${landingPath(session, next)}`);

  return (
    <AuthStudio
      captchaMode={currentCaptchaMode()}
      next={next}
      initialMode={oneParam(query.mode) === 'signup' ? 'signup' : 'signin'}
      problem={PROBLEMS.find((value) => value === oneParam(query.error)) ?? null}
    />
  );
}
