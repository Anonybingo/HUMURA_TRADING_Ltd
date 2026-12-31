import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { SignOutButton } from '@/components/auth/sign-out-button';
import { AdminNav } from '@/components/admin/admin-nav';
import { ScopedMessages } from '@/components/site/scoped-messages';
import { requireStaffPage } from '@/lib/dal/staff-page';

// Per-request rendering: private pages, a CSP nonce and the session cookie.
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function AdminLayout({ children, params }: LayoutProps<'/[locale]/admin'>) {
  const { locale } = await params;
  setRequestLocale(locale as never);
  // Layouts do not run again on in-app navigation, so every page repeats this check.
  await requireStaffPage(locale, '/admin');
  const t = await getTranslations('Admin');
  const portal = await getTranslations('Portal');

  return (
    <ScopedMessages namespaces={['Common', 'Errors', 'Admin', 'Pass']}>
      <div className="mx-auto max-w-5xl px-4 py-6 md:py-10">
        <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <p className="text-sm font-bold text-steel-700">{t('title')}</p>
          <SignOutButton>{portal('signOut')}</SignOutButton>
        </div>
        <AdminNav />
        <div className="mt-6">{children}</div>
      </div>
    </ScopedMessages>
  );
}
