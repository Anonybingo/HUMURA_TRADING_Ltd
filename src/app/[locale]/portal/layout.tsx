import type { Metadata } from 'next';
import { setRequestLocale } from 'next-intl/server';
import { ScopedMessages } from '@/components/site/scoped-messages';

// Per-request rendering: private pages, a CSP nonce and the session cookie.
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function PortalLayout({ children, params }: LayoutProps<'/[locale]/portal'>) {
  const { locale } = await params;
  setRequestLocale(locale as never);
  return (
    <ScopedMessages
      namespaces={['Common', 'Errors', 'Auth', 'Pass', 'Portal', 'Onboarding', 'Settings']}
    >
      {children}
    </ScopedMessages>
  );
}
