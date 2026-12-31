'use client';

import { LogIn } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link, usePathname } from '@/i18n/navigation';

/**
 * The way into the portal. A static page can't know whether you're signed in, so /auth sends
 * signed-in people straight to their own page. Hidden where it would make no sense.
 */
export function SignInLink() {
  const t = useTranslations('Nav');
  const path = usePathname();
  if (/^\/(auth|portal|admin)(\/|$)/.test(path)) return null;
  return (
    <Link
      href="/auth"
      prefetch={false}
      className="inline-flex min-h-10 items-center gap-1.5 rounded-md px-2 text-sm font-bold text-ink hover:bg-ice-100 focus-visible:outline-2 focus-visible:outline-ring"
    >
      <LogIn aria-hidden className="size-4" />
      <span className="max-[24rem]:sr-only">{t('signIn')}</span>
    </Link>
  );
}
