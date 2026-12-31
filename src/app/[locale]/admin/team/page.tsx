import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { RoleForm } from '@/components/admin/role-form';
import { StatusPill } from '@/components/domain/status-pill';
import { Alert } from '@/components/ui/alert';
import { listStaff } from '@/lib/dal/admin';
import { requireStaffPage } from '@/lib/dal/staff-page';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Admin.nav');
  return { title: t('team') };
}

export default async function TeamPage({ params }: PageProps<'/[locale]/admin/team'>) {
  const { locale } = await params;
  setRequestLocale(locale as never);
  const { session, superAdmin } = await requireStaffPage(locale, '/admin/team');
  const t = await getTranslations('Admin');
  if (!superAdmin) return <Alert>{t('superOnly')}</Alert>;

  const staff = await listStaff(session);

  return (
    <>
      <h1 className="text-2xl font-extrabold tracking-tight">{t('team.title')}</h1>
      <p className="mt-1 max-w-2xl text-steel-700">{t('team.intro')}</p>
      <RoleForm />
      <h2 className="mt-8 font-bold">{t('team.current')}</h2>
      <ul className="mt-2 divide-y divide-steel-200 rounded-xl border border-steel-300 bg-card">
        {staff.map((person) => (
          <li key={person.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
            <div className="min-w-0 grow">
              <p className="truncate font-bold">{person.full_name ?? '—'}</p>
              <p className="truncate text-sm text-steel-500">
                {person.email ?? person.phone ?? '—'}
              </p>
            </div>
            <span className="text-sm font-semibold">{t(`roles.${person.role}`)}</span>
            <StatusPill
              status={person.account_status}
              label={t(`status.${person.account_status}`)}
            />
          </li>
        ))}
      </ul>
    </>
  );
}
