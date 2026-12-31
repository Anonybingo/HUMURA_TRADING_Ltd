import type { Metadata } from 'next';
import { setRequestLocale } from 'next-intl/server';
import { ScopedMessages } from '@/components/site/scoped-messages';

// Per-request rendering: the Content-Security-Policy nonce and the session cookie need it.
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function AuthLayout({ children, params }: LayoutProps<'/[locale]/auth'>) {
  const { locale } = await params;
  setRequestLocale(locale as never);
  return (
    <ScopedMessages namespaces={['Common', 'Errors', 'Auth', 'Pass']}>{children}</ScopedMessages>
  );
}
