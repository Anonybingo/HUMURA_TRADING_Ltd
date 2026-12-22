import {
  Beef,
  Bird,
  Factory,
  Scissors,
  ShieldCheck,
  Snowflake,
  Truck,
  Warehouse,
} from 'lucide-react';
import type { Locale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ColdChainBlueprint } from '@/components/home/cold-chain-blueprint';
import { TemperatureBadge } from '@/components/domain/temperature-badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Link } from '@/i18n/navigation';

const STAGES = [
  { key: 'intake', Icon: Warehouse },
  { key: 'processing', Icon: Factory },
  { key: 'inspection', Icon: ShieldCheck },
  { key: 'chilling', Icon: Snowflake },
  { key: 'cutting', Icon: Scissors },
  { key: 'dispatch', Icon: Truck },
] as const;

/* Mirrors the active species in the `meat_types` reference data (storage ranges in °C). */
const SPECIES = [
  { key: 'beef', minC: 0, maxC: 4, Icon: Beef },
  { key: 'goat', minC: 0, maxC: 4, Icon: Beef },
  { key: 'mutton', minC: 0, maxC: 4, Icon: Beef },
  { key: 'poultry', minC: 0, maxC: 2, Icon: Bird },
] as const;

const ZONES = ['kamonyi', 'kigali', 'southern', 'pickup'] as const;

export default async function HomePage({ params }: PageProps<'/[locale]'>) {
  const { locale } = await params;
  setRequestLocale(locale as Locale);

  const [home, chain, blueprint, products, delivery, common, meta] = await Promise.all([
    getTranslations('Home'),
    getTranslations('ColdChain'),
    getTranslations('Blueprint'),
    getTranslations('Products'),
    getTranslations('Delivery'),
    getTranslations('Common'),
    getTranslations('Metadata'),
  ]);

  return (
    <>
      <section className="blueprint-grid border-b">
        <div className="mx-auto max-w-6xl px-4 py-12 md:py-20">
          <p className="mb-3 font-mono text-xs font-semibold tracking-widest text-crimson-700 uppercase">
            {home('eyebrow')}
          </p>
          <h1 className="max-w-3xl text-4xl leading-tight font-extrabold tracking-tight md:text-6xl">
            {home('title')}
          </h1>
          <p className="mt-5 max-w-2xl text-lg text-steel-700">{meta('description')}</p>
          <p className="mt-2 text-sm font-semibold">{common('location')}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild size="lg">
              <Link href={{ pathname: '/', hash: 'cold-chain' }}>{home('ctaColdChain')}</Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link href={{ pathname: '/', hash: 'products' }}>{home('ctaProducts')}</Link>
            </Button>
          </div>
          <Card className="mt-12 overflow-hidden p-3 md:p-6">
            <ColdChainBlueprint
              title={home('blueprintAlt')}
              labels={{
                intake: blueprint('intake'),
                rail: blueprint('rail'),
                chill: blueprint('chill'),
                dispatch: blueprint('dispatch'),
              }}
            />
          </Card>
        </div>
      </section>

      <section id="cold-chain" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-16">
        <h2 className="text-3xl font-extrabold tracking-tight">{chain('title')}</h2>
        <p className="mt-2 text-steel-700">{chain('intro')}</p>
        <ol className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {STAGES.map(({ key, Icon }, index) => (
            <li key={key}>
              <Card className="h-full">
                <CardHeader>
                  <span className="flex items-center justify-between">
                    <span className="font-mono text-xs font-semibold text-crimson-700">
                      {chain('step', { number: String(index + 1).padStart(2, '0') })}
                    </span>
                    <Icon aria-hidden="true" className="size-5 text-steel-500" />
                  </span>
                  <CardTitle>{chain(`${key}.title`)}</CardTitle>
                </CardHeader>
                <CardContent>{chain(`${key}.body`)}</CardContent>
              </Card>
            </li>
          ))}
        </ol>
      </section>

      <section id="products" className="scroll-mt-20 border-y bg-card">
        <div className="mx-auto max-w-6xl px-4 py-16">
          <h2 className="text-3xl font-extrabold tracking-tight">{products('title')}</h2>
          <p className="mt-2 max-w-2xl text-steel-700">{products('intro')}</p>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {SPECIES.map(({ key, minC, maxC, Icon }) => (
              <li key={key}>
                <Card className="h-full">
                  <CardHeader>
                    <Icon aria-hidden="true" className="size-6 text-crimson-600" />
                    <CardTitle>{products(`${key}.name`)}</CardTitle>
                  </CardHeader>
                  <CardContent className="flex flex-col items-start gap-3">
                    <p>{products(`${key}.cuts`)}</p>
                    <TemperatureBadge minC={minC} maxC={maxC} locale={locale as Locale} />
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section id="delivery" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-16">
        <h2 className="text-3xl font-extrabold tracking-tight">{delivery('title')}</h2>
        <p className="mt-2 text-steel-700">{delivery('intro')}</p>
        <ul className="mt-6 flex flex-wrap gap-3">
          {ZONES.map((zone) => (
            <li
              key={zone}
              className="flex items-center gap-2 rounded-full border bg-card px-4 py-2 text-sm font-semibold"
            >
              <Truck aria-hidden="true" className="size-4 text-steel-500" />
              {delivery(zone)}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
