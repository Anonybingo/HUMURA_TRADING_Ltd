import type { Metadata } from 'next';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { DeviceManager, type DeviceRow } from '@/components/admin/device-manager';
import { Alert } from '@/components/ui/alert';
import { listGateDevices } from '@/lib/dal/admin';
import { requireStaffPage } from '@/lib/dal/staff-page';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Admin.nav');
  return { title: t('devices') };
}

export default async function DevicesPage({ params }: PageProps<'/[locale]/admin/devices'>) {
  const { locale } = await params;
  setRequestLocale(locale as never);
  const { session, superAdmin } = await requireStaffPage(locale, '/admin/devices');
  const t = await getTranslations('Admin');
  if (!superAdmin) return <Alert>{t('superOnly')}</Alert>;

  const devices = await listGateDevices(session);
  const format = await getFormatter();
  // Dates are formatted here: browsers don't all know Kinyarwanda, the server does.
  const rows: DeviceRow[] = devices.map((device) => ({
    id: device.id,
    label: device.device_label,
    active: device.status === 'active',
    lastSeen: device.last_sync_at
      ? format.dateTime(new Date(device.last_sync_at), { dateStyle: 'medium', timeStyle: 'short' })
      : null,
  }));

  return (
    <>
      <h1 className="text-2xl font-extrabold tracking-tight">{t('devices.title')}</h1>
      <p className="mt-1 text-steel-700">{t('devices.intro')}</p>
      <DeviceManager devices={rows} />
    </>
  );
}
