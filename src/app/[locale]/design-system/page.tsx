import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { connection } from 'next/server';
import type { Locale } from 'next-intl';
import { setRequestLocale } from 'next-intl/server';
import { StatusPill, type AccountStatus } from '@/components/domain/status-pill';
import { TemperatureBadge } from '@/components/domain/temperature-badge';
import { VerdictPanel } from '@/components/domain/verdict-panel';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { isDesignSystemEnabled } from '@/lib/env.server';
import { formatKg, formatRwf } from '@/lib/format';

export const metadata: Metadata = {
  title: 'Design system',
  robots: { index: false, follow: false },
};

const STATUSES: AccountStatus[] = [
  'incomplete_profile',
  'pending_approval',
  'approved',
  'rejected',
  'suspended',
];

/**
 * Developer reference for the tokens and components (English only). Visible in development, and in
 * production only when HUMURA_ENABLE_DESIGN_SYSTEM=true.
 */
export default async function DesignSystemPage({ params }: PageProps<'/[locale]/design-system'>) {
  await connection();
  if (!isDesignSystemEnabled()) notFound();
  const { locale } = await params;
  setRequestLocale(locale as Locale);
  const code = locale as Locale;

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-10 px-4 py-12">
      <div>
        <h1 className="text-3xl font-extrabold">Design system</h1>
        <p className="text-steel-700">Clean Cold-Chain tokens and components.</p>
      </div>

      <section aria-labelledby="ds-buttons">
        <h2 id="ds-buttons" className="mb-3 text-xl font-bold">
          Buttons
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          <Button>Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="outline">Outline</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="destructive">Destructive</Button>
          <Button size="lg">Large (gate)</Button>
          <Button disabled>Disabled</Button>
        </div>
      </section>

      <section aria-labelledby="ds-fields">
        <h2 id="ds-fields" className="mb-3 text-xl font-bold">
          Fields and messages
        </h2>
        <div className="grid gap-4 md:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ds-name">Business name</Label>
            <Input id="ds-name" placeholder="Kamonyi Butchery" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="ds-tin">TIN (invalid state)</Label>
            <Input
              id="ds-tin"
              aria-invalid="true"
              defaultValue="000000000"
              aria-describedby="ds-tin-error"
            />
            <p id="ds-tin-error" className="text-sm text-crimson-700">
              Enter a real 9-digit TIN.
            </p>
          </div>
          <Alert>Your application is waiting for review.</Alert>
          <Alert variant="error">Your account is suspended. Contact support.</Alert>
        </div>
      </section>

      <section aria-labelledby="ds-status">
        <h2 id="ds-status" className="mb-3 text-xl font-bold">
          Status, badges and figures
        </h2>
        <div className="flex flex-wrap items-center gap-3">
          {STATUSES.map((status) => (
            <StatusPill key={status} status={status} label={status.replace('_', ' ')} />
          ))}
          <Badge variant="chill">Chill</Badge>
          <Badge variant="crimson">Live</Badge>
          <TemperatureBadge minC={0} maxC={4} locale={code} />
        </div>
        <Card className="mt-4 max-w-sm">
          <CardHeader>
            <CardTitle>Figures use the mono face</CardTitle>
          </CardHeader>
          <CardContent className="font-mono text-ink">
            <p>{formatRwf(1250000, code)}</p>
            <p>{formatKg(12.375, code)}</p>
            <p className="tracking-widest">HMR-7KQ2-MX (sample)</p>
          </CardContent>
        </Card>
      </section>

      <section aria-labelledby="ds-verdicts">
        <h2 id="ds-verdicts" className="mb-3 text-xl font-bold">
          Gate verdicts
        </h2>
        <div className="grid gap-3 md:grid-cols-2">
          <VerdictPanel verdict="verified" title="Verified">
            Approved client
          </VerdictPanel>
          <VerdictPanel verdict="pending" title="Pending">
            Awaiting approval
          </VerdictPanel>
          <VerdictPanel verdict="blocked" title="Blocked">
            Account suspended
          </VerdictPanel>
          <VerdictPanel verdict="invalid" title="Invalid">
            Code not recognised
          </VerdictPanel>
        </div>
      </section>
    </div>
  );
}
