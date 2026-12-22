'use client';

import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/button';

export default function ErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations('ErrorPage');

  return (
    <div className="mx-auto max-w-xl px-4 py-24 text-center" role="alert">
      <h1 className="text-3xl font-extrabold">{t('title')}</h1>
      <p className="mt-3 text-steel-700">{t('body')}</p>
      <Button className="mt-6" onClick={() => reset()}>
        {t('retry')}
      </Button>
    </div>
  );
}
