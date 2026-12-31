import type { Metadata } from 'next';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { StatusPill } from '@/components/domain/status-pill';
import { Alert } from '@/components/ui/alert';
import { Link } from '@/i18n/navigation';
import { listApplications } from '@/lib/dal/admin';
import { oneParam } from '@/lib/dal/page-session';
import { requireStaffPage } from '@/lib/dal/staff-page';
import { cn } from '@/lib/utils';

const STATUSES = [
  'pending_approval',
  'approved',
  'rejected',
  'suspended',
  'incomplete_profile',
] as const;

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Admin.nav');
  return { title: t('applications') };
}

export default async function ApplicationsPage({
  params,
  searchParams,
}: PageProps<'/[locale]/admin'>) {
  const { locale } = await params;
  setRequestLocale(locale as never);
  const { session, superAdmin } = await requireStaffPage(locale, '/admin');
  const t = await getTranslations('Admin');
  if (!superAdmin) return <Alert>{t('superOnly')}</Alert>;

  const wanted = oneParam((await searchParams).status);
  const status = STATUSES.find((value) => value === wanted) ?? 'pending_approval';
  const rows = await listApplications(session, status);
  const pass = await getTranslations('Pass');
  const format = await getFormatter();

  return (
    <>
      <h1 className="text-2xl font-extrabold tracking-tight">{t('nav.applications')}</h1>
      <nav aria-label={t('statusLabel')} className="mt-4 flex flex-wrap gap-2">
        {STATUSES.map((value) => (
          <Link
            key={value}
            href={{ pathname: '/admin', query: { status: value } }}
            aria-current={value === status ? 'true' : undefined}
            className={cn(
              'flex min-h-10 items-center rounded-full border px-4 text-sm font-semibold',
              value === status
                ? 'border-ink bg-ink text-white'
                : 'border-steel-300 bg-card hover:bg-ice-100',
            )}
          >
            {t(`status.${value}`)}
          </Link>
        ))}
      </nav>

      {rows.length === 0 ? (
        <p className="mt-6 rounded-xl border border-dashed border-steel-300 p-8 text-center text-steel-700">
          {t('empty')}
        </p>
      ) : (
        <ul className="mt-6 divide-y divide-steel-200 rounded-xl border border-steel-300 bg-card">
          {rows.map((row) => {
            const tier = row.buyer_tier ?? row.requested_buyer_tier;
            const sent = row.onboarding_completed_at;
            return (
              <li key={row.id}>
                <Link
                  href={`/admin/applications/${row.id}`}
                  className="grid gap-1 px-4 py-3 hover:bg-ice-100 sm:grid-cols-[minmax(0,2fr)_minmax(0,1.4fr)_10rem_9rem_auto] sm:items-center sm:gap-4"
                >
                  <span className="truncate font-bold">
                    {row.business_name ?? row.full_name ?? '—'}
                  </span>
                  <span className="truncate text-sm text-steel-700">{row.full_name ?? '—'}</span>
                  <span className="text-sm">{tier ? pass(`tiers.${tier}`) : '—'}</span>
                  <span className="text-sm text-steel-500">
                    {sent ? format.dateTime(new Date(sent), { dateStyle: 'medium' }) : '—'}
                  </span>
                  <StatusPill
                    status={row.account_status}
                    label={t(`status.${row.account_status}`)}
                  />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
