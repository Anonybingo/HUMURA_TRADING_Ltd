import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ConfirmLink } from '@/components/auth/confirm-link';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { oneParam } from '@/lib/dal/page-session';
import { confirmSchema } from '@/lib/schemas/auth';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Auth');
  return { title: t('confirmTitle'), referrer: 'no-referrer' };
}

export default async function ConfirmPage({
  params,
  searchParams,
}: PageProps<'/[locale]/auth/confirm'>) {
  const { locale } = await params;
  setRequestLocale(locale as never);
  const t = await getTranslations('Auth');
  const query = await searchParams;
  const link = confirmSchema.safeParse({
    token_hash: oneParam(query.token_hash),
    type: oneParam(query.type),
  });

  return (
    <div className="mx-auto max-w-md px-4 py-12">
      <h1 className="text-2xl font-extrabold tracking-tight">{t('confirmTitle')}</h1>
      {link.success ? (
        <>
          <p className="mt-2 text-steel-700">{t('confirmBody')}</p>
          <ConfirmLink tokenHash={link.data.token_hash} type={link.data.type} />
        </>
      ) : (
        <div className="mt-4 space-y-4">
          <Alert variant="error">{t('confirmInvalid')}</Alert>
          <Button asChild variant="outline" className="w-full">
            <Link href="/auth">{t('backToSignIn')}</Link>
          </Button>
        </div>
      )}
    </div>
  );
}
