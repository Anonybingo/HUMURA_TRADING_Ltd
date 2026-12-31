import { ArrowLeft, ExternalLink } from 'lucide-react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { z } from 'zod';
import { DecisionPanel } from '@/components/admin/decision-panel';
import { StatusPill } from '@/components/domain/status-pill';
import { Alert } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { LOCALE_NAMES } from '@/i18n/names';
import { Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { ApiError } from '@/lib/api/errors';
import { getOnboardingOptions } from '@/lib/dal/account';
import { getApplication } from '@/lib/dal/admin';
import { requireStaffPage } from '@/lib/dal/staff-page';
import type { Session } from '@/lib/dal/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('Admin.nav');
  return { title: t('applications') };
}

async function load(session: Session, id: string) {
  try {
    return await getApplication(session, id);
  } catch (error) {
    if (error instanceof ApiError && error.code === 'not_found') notFound();
    throw error;
  }
}

function Rows({ rows }: { rows: readonly (readonly [string, string | null | undefined])[] }) {
  return (
    <dl className="divide-y divide-steel-200">
      {rows.map(([label, value]) =>
        value ? (
          <div key={label} className="grid gap-1 py-2 text-sm sm:grid-cols-[13rem_1fr] sm:gap-4">
            <dt className="text-steel-700">{label}</dt>
            <dd className="font-semibold break-words">{value}</dd>
          </div>
        ) : null,
      )}
    </dl>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section aria-label={title} className="rounded-2xl border border-steel-300 bg-card p-5">
      <h2 className="mb-2 font-bold">{title}</h2>
      {children}
    </section>
  );
}

export default async function ApplicationPage({
  params,
}: PageProps<'/[locale]/admin/applications/[id]'>) {
  const { locale, id } = await params;
  setRequestLocale(locale as never);
  const { session, superAdmin } = await requireStaffPage(locale, `/admin/applications/${id}`);
  const t = await getTranslations('Admin');
  if (!superAdmin) return <Alert>{t('superOnly')}</Alert>;
  if (!z.uuid().safeParse(id).success) notFound();

  const [{ profile, business }, options] = await Promise.all([
    load(session, id),
    getOnboardingOptions(session),
  ]);
  const f = await getTranslations('Onboarding.fields');
  const o = await getTranslations('Onboarding');
  const pass = await getTranslations('Pass');
  const format = await getFormatter();
  const tier = profile.buyer_tier ?? profile.requested_buyer_tier ?? 'retail';
  const name = business?.trading_name ?? business?.legal_name ?? profile.full_name ?? '—';
  const localName = (
    list: { id: string; name_en: string; name_fr: string; name_rw: string }[],
    key: string,
  ) => list.find((item) => item.id === key)?.[`name_${locale as AppLocale}`];
  const documents = [
    { kind: 'certificate', path: business?.rdb_or_rca_cert_path, label: t('certificate') },
    { kind: 'license', path: business?.business_license_path, label: t('license') },
  ].filter((item) => item.path);
  const base = `/api/v1/admin/applications/${profile.id}`;

  return (
    <div>
      <Button asChild variant="ghost" size="sm" className="-ml-3">
        <Link href="/admin">
          <ArrowLeft aria-hidden />
          {t('back')}
        </Link>
      </Button>
      <div className="mt-2 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-extrabold tracking-tight">{name}</h1>
        <StatusPill status={profile.account_status} label={t(`status.${profile.account_status}`)} />
      </div>
      <p className="mt-1 text-sm text-steel-700">
        {pass(`tiers.${tier}`)}
        {profile.onboarding_completed_at
          ? `, ${format.dateTime(new Date(profile.onboarding_completed_at), { dateStyle: 'medium' })}`
          : ''}
        {profile.customer_code ? `, ${t('customerCode')} ${profile.customer_code}` : ''}
      </p>
      {profile.rejection_reason ? <Alert className="mt-4">{profile.rejection_reason}</Alert> : null}

      <div className="mt-6 grid items-start gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-6">
          <Panel title={t('contact')}>
            <Rows
              rows={[
                [f('fullName'), profile.full_name],
                [f('phone'), profile.phone],
                [f('contactEmail'), profile.email],
                [f('language'), LOCALE_NAMES[profile.preferred_locale]],
              ]}
            />
          </Panel>
          {business ? (
            <Panel title={t('business')}>
              <Rows
                rows={[
                  [f('legalName'), business.legal_name],
                  [f('tradingName'), business.trading_name],
                  [
                    f('entityType'),
                    business.legal_name
                      ? o(`entity.${business.entity_type as 'company_ltd'}`)
                      : null,
                  ],
                  [f('tin'), business.tin_number],
                  [
                    tier === 'hospitality' ? f('managerName') : f('repName'),
                    business.authorized_rep_name,
                  ],
                  [f('repTitle'), business.authorized_rep_title],
                  [f('district'), business.district],
                  [f('sector'), business.sector],
                  [f('cell'), business.cell],
                  [f('landmark'), business.address_landmark],
                  [f('hours'), business.operating_hours],
                  [
                    f('coldStorage'),
                    business.cold_storage_type
                      ? o(`coldStorage.${business.cold_storage_type as 'deep_freezer'}`)
                      : null,
                  ],
                  [
                    f('transport'),
                    business.transport_type
                      ? o(`transport.${business.transport_type as 'insulated_van'}`)
                      : null,
                  ],
                  [f('plates'), business.vehicle_plates.join(', ')],
                  [
                    f('zone'),
                    business.preferred_zone_id
                      ? localName(options.zones, business.preferred_zone_id)
                      : null,
                  ],
                  [f('window'), business.delivery_window_pref],
                  [f('weeklyKg'), business.estimated_weekly_kg?.toString()],
                  [
                    f('meats'),
                    business.preferred_meat_type_ids
                      .map((meat) => localName(options.meats, meat))
                      .filter(Boolean)
                      .join(', '),
                  ],
                  [f('handling'), o(`handling.${business.handling_pref as 'any'}`)],
                  [f('secondPhone'), business.secondary_phone],
                  [f('billingEmail'), business.billing_email],
                ]}
              />
            </Panel>
          ) : null}
          <Panel title={t('documents')}>
            <div className="flex flex-wrap items-start gap-4">
              {profile.avatar_url ? (
                // A private image from our own route, not for the image optimizer.
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={`${base}/avatar`}
                  alt={f('photo')}
                  className="size-28 rounded-lg border object-cover"
                />
              ) : (
                <p className="text-sm text-steel-700">{t('noPhoto')}</p>
              )}
              <div className="flex flex-col gap-2">
                {documents.length ? (
                  documents.map((document) => (
                    <Button key={document.kind} asChild variant="outline">
                      <a href={`${base}/documents/${document.kind}`} target="_blank" rel="noopener">
                        <ExternalLink aria-hidden />
                        {document.label}
                      </a>
                    </Button>
                  ))
                ) : (
                  <p className="text-sm text-steel-700">{t('noDocuments')}</p>
                )}
              </div>
            </div>
          </Panel>
        </div>
        <aside className="rounded-2xl border border-steel-300 bg-card p-5 lg:sticky lg:top-20">
          <DecisionPanel
            key={profile.account_status}
            id={profile.id}
            status={profile.account_status}
            tier={tier}
          />
        </aside>
      </div>
    </div>
  );
}
