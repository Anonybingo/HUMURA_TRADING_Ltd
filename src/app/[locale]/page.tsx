import { hasLocale } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { TemperatureBadge } from '@/components/domain/temperature-badge';
import { CutExplorer } from '@/components/experience/cut-explorer';
import { Experience } from '@/components/experience/experience';
import { Button } from '@/components/ui/button';
import { Link } from '@/i18n/navigation';
import { routing } from '@/i18n/routing';
import { speciesMedia } from '@/lib/catalog/media';
import { getCatalogPreview } from '@/lib/dal/catalog';

// Rebuilt at most once a minute, so stock levels stay fresh without a database call per visit.
export const revalidate = 60;

const ZONES = ['kamonyi', 'kigali', 'southern', 'pickup'] as const;
const AUDIENCES = ['retail', 'wholesale', 'hospitality'] as const;

/** One stage of the story. The drawing sheet follows whichever panel is being read. */
function Panel({
  stage,
  id,
  title,
  children,
}: {
  stage: number;
  id?: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section
      id={id}
      data-stage={stage}
      aria-labelledby={`stage-${stage}-title`}
      className="story-panel"
    >
      <div className="story-panel-body">
        <h2
          id={`stage-${stage}-title`}
          className="flex items-start gap-3 text-2xl font-extrabold tracking-tight md:text-3xl"
        >
          <span className="balloon" aria-hidden="true">
            {stage}
          </span>
          <span className="pt-0.5">{title}</span>
        </h2>
        <div className="mt-4 space-y-4 text-lg text-steel-700">{children}</div>
      </div>
    </section>
  );
}

export default async function HomePage({ params }: PageProps<'/[locale]'>) {
  const { locale: requested } = await params;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;
  setRequestLocale(locale);

  const [home, line, delivery, supply, common, meta, catalog] = await Promise.all([
    getTranslations('Home'),
    getTranslations('Line'),
    getTranslations('Delivery'),
    getTranslations('Supply'),
    getTranslations('Common'),
    getTranslations('Metadata'),
    getCatalogPreview(locale),
  ]);

  // The photo list and pin overrides are fixed at build time (next.config.ts).
  const media = speciesMedia(
    catalog.species.map((species) => species.slug),
    process.env.SPECIES_PHOTOS,
    process.env.SPECIES_HOTSPOTS,
  );

  // Side by side on phones too: long labels (Kinyarwanda) wrap inside their button.
  const cta = 'sheen h-auto min-h-12 py-2 text-center leading-snug whitespace-normal';
  const hero = (
    <div>
      <h1 className="text-[1.875rem] leading-[1.12] font-extrabold tracking-tight sm:text-4xl sm:leading-[1.08] md:text-5xl">
        {home('title')}
      </h1>
      <p className="mt-3 max-w-xl text-base text-steel-700 sm:mt-5 sm:text-lg">
        {meta('description')}
      </p>
      <p className="mt-2 text-sm font-semibold sm:mt-3 sm:text-base">{common('location')}</p>
      <div className="mt-5 grid grid-cols-2 gap-3 sm:mt-7 sm:flex sm:flex-wrap">
        <Button asChild size="lg" className={`${cta} px-3 sm:px-6`}>
          <Link href={{ pathname: '/', hash: 'cold-chain' }}>{home('ctaColdChain')}</Link>
        </Button>
        <Button asChild size="lg" variant="outline" className={`${cta} px-3 sm:px-6`}>
          <Link href={{ pathname: '/', hash: 'products' }}>{home('ctaProducts')}</Link>
        </Button>
      </div>
    </div>
  );

  return (
    <>
      <div className="blueprint-grid">
        <Experience hero={hero}>
          <Panel stage={1} id="cold-chain" title={line('intake.title')}>
            <p>{line('intake.body')}</p>
          </Panel>

          <Panel stage={2} title={line('rail.title')}>
            <p>{line('rail.body')}</p>
            <p className="border-l-4 border-crimson-600 bg-card py-2 pl-4 font-semibold text-ink">
              {line('rail.inspection')}
            </p>
          </Panel>

          <Panel stage={3} title={line('chill.title')}>
            <p>{line('chill.body')}</p>
            <dl className="divide-y divide-steel-200 border-y border-steel-200 bg-card text-base">
              <div className="flex items-center justify-between gap-4 px-3 py-2">
                <dt className="font-semibold text-ink">{line('chill.blast')}</dt>
                <dd>
                  <TemperatureBadge minC={0} maxC={2} locale={locale} />
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 px-3 py-2">
                <dt className="font-semibold text-ink">{line('chill.storage')}</dt>
                <dd>
                  <TemperatureBadge minC={0} maxC={4} locale={locale} />
                </dd>
              </div>
            </dl>
            <div className="mist" aria-hidden="true" />
          </Panel>

          <Panel stage={4} id="products" title={line('cuts.title')}>
            <p>{line('cuts.body')}</p>
            <div className="text-base text-ink">
              <CutExplorer catalog={catalog} media={media} />
            </div>
          </Panel>

          <Panel stage={5} id="delivery" title={line('dispatch.title')}>
            <p>{line('dispatch.body')}</p>
            <h3 className="pt-2 text-lg font-bold text-ink">{delivery('title')}</h3>
            <p className="text-base">{delivery('intro')}</p>
            <ul className="divide-y divide-steel-200 border-y border-steel-200 bg-card text-base font-semibold text-ink">
              {ZONES.map((zone) => (
                <li key={zone} className="px-3 py-2">
                  {delivery(zone)}
                </li>
              ))}
            </ul>
          </Panel>
        </Experience>
      </div>

      <section aria-labelledby="supply-title" className="border-t bg-card">
        <div className="mx-auto max-w-6xl px-4 py-16">
          <h2 id="supply-title" className="text-3xl font-extrabold tracking-tight">
            {supply('title')}
          </h2>
          <dl className="mt-8 grid gap-8 md:grid-cols-3">
            {AUDIENCES.map((key) => (
              <div key={key} className="border-t-2 border-ink pt-4">
                <dt className="font-bold">{supply(`${key}.title`)}</dt>
                <dd className="mt-2 text-steel-700">{supply(`${key}.body`)}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-8 font-semibold">{supply('soon')}</p>
        </div>
      </section>
    </>
  );
}
