'use client';

/**
 * Pick a meat, then a cut: its place on the photograph, what it is good for, how it is packed and kept
 * and, when the database is connected, its retail price and availability.
 */
import Image from 'next/image';
import { useLocale, useTranslations } from 'next-intl';
import { Tabs } from 'radix-ui';
import { useState, type KeyboardEvent } from 'react';
import type { AppLocale } from '@/i18n/routing';
import { CUT_REGIONS, groupCuts, type CutRegion } from '@/lib/catalog/cuts';
import type { SpeciesMedia } from '@/lib/catalog/media';
import type { CatalogCut, CatalogPreview, CatalogSpecies } from '@/lib/catalog/schema';
import { formatRwf, formatTempRange } from '@/lib/format';
import { PICK_EVENT } from './signals';
import { SpeciesFrame } from './species-frame';
import { useHoverIntent } from './use-hover-intent';

const ANIMALS = ['beef', 'goat', 'mutton', 'poultry', 'pork', 'rabbit'] as const;
type Animal = (typeof ANIMALS)[number];
const isAnimal = (slug: string): slug is Animal => (ANIMALS as readonly string[]).includes(slug);

/** Tells the 3D cutting hall that the reader chose something. */
const announceChoice = () => window.dispatchEvent(new Event(PICK_EVENT));

function Price({ cut }: { cut: CatalogCut }) {
  const t = useTranslations('Cuts');
  const locale = useLocale() as AppLocale;
  return (
    <span className="cut-price">{t('perKg', { price: formatRwf(cut.priceRwf, locale) })}</span>
  );
}

function Stock({ cut }: { cut: CatalogCut }) {
  const t = useTranslations('Cuts');
  return (
    <span className="cut-stock" data-availability={cut.availability}>
      {t(`availability.${cut.availability}`)}
    </span>
  );
}

function CutList({ cuts }: { cuts: readonly CatalogCut[] }) {
  return (
    <ul className="cut-list">
      {cuts.map((cut, index) => (
        <li key={`${cut.key}-${index}`}>
          <span className="cut-name">{cut.name}</span>
          <Price cut={cut} />
          <Stock cut={cut} />
        </li>
      ))}
    </ul>
  );
}

function CutSpec({
  species,
  region,
  listed,
  closeUp,
  connected,
}: {
  species: CatalogSpecies;
  region: CutRegion;
  listed: readonly CatalogCut[];
  closeUp: string | undefined;
  connected: boolean;
}) {
  const t = useTranslations('Cuts');
  const locale = useLocale() as AppLocale;
  const name = t(`region.${region.label}`);
  const only = listed.length === 1 ? listed[0] : undefined;

  return (
    <div className="cut-spec-body">
      <div className="cut-spec-head">
        {closeUp && (
          <Image
            src={closeUp}
            alt={t('closeUpAlt', { cut: name })}
            width={64}
            height={64}
            className="cut-close-up"
          />
        )}
        <h3>{name}</h3>
        {only && <Price cut={only} />}
      </div>
      <p>{t(`about.${region.label}`)}</p>
      <dl>
        <div>
          <dt>{t('packingLabel')}</dt>
          <dd>{t('packing')}</dd>
        </div>
        <div>
          <dt>{t('storageLabel')}</dt>
          <dd>{formatTempRange(species.tempMinC, species.tempMaxC, locale)}</dd>
        </div>
      </dl>
      {only && <Stock cut={only} />}
      {listed.length > 1 && <CutList cuts={listed} />}
      {listed.length === 0 && connected && species.cuts.length > 0 && (
        <p className="cut-missing">{t('notListed')}</p>
      )}
    </div>
  );
}

function SpeciesPanel({
  species,
  shortName,
  media,
  underlay,
  connected,
}: {
  species: CatalogSpecies;
  /** "Poultry" rather than "Poultry (Chicken)": the caption has to fit a phone. */
  shortName: string;
  media: SpeciesMedia;
  underlay: SpeciesMedia | null;
  connected: boolean;
}) {
  const t = useTranslations('Cuts');
  const locale = useLocale() as AppLocale;
  const regions = CUT_REGIONS[species.slug] ?? [];
  const { byRegion, other } = groupCuts(regions, species.cuts);

  // Open on something that can be bought, when there is one.
  const initial = regions.find((region) => byRegion.has(region.id)) ?? regions[0];
  const [regionId, setRegionId] = useState(initial?.id);
  const [locked, setLocked] = useState(false);
  const region = regions.find((candidate) => candidate.id === regionId);
  const hover = useHoverIntent();

  const select = (id: string) => {
    if (id !== regionId) announceChoice();
    setRegionId(id);
    setLocked(true);
  };
  const release = () => setLocked(false);
  const escape = (event: KeyboardEvent) => {
    if (event.key === 'Escape') release();
  };

  return (
    <div onKeyDown={escape}>
      <SpeciesFrame
        name={species.name}
        media={media}
        underlay={underlay}
        regions={regions}
        selected={region}
        locked={locked}
        onSelect={select}
        onRelease={release}
        caption={
          <>
            <strong>{shortName}</strong>
            <span className="showcase-temp">
              {formatTempRange(species.tempMinC, species.tempMaxC, locale)}
            </span>
            <span className="showcase-handling">
              {species.slug === 'pork' ? t('handling.nonHalal') : t('handling.separate')}
            </span>
          </>
        }
      />

      {regions.length > 0 && (
        <div role="group" aria-label={t('choose')} className="cut-choices">
          {regions.map((candidate) => (
            <button
              key={candidate.id}
              type="button"
              aria-pressed={candidate.id === regionId}
              data-listed={byRegion.has(candidate.id) ? '' : undefined}
              onClick={() => select(candidate.id)}
              onPointerEnter={(event) => hover.enter(event, () => select(candidate.id))}
              onPointerLeave={hover.leave}
            >
              {t(`region.${candidate.label}`)}
            </button>
          ))}
        </div>
      )}

      {region && (
        <div className="cut-spec" aria-live="polite">
          <CutSpec
            key={region.id}
            species={species}
            region={region}
            listed={byRegion.get(region.id) ?? []}
            closeUp={media.closeUps[region.id]}
            connected={connected}
          />
        </div>
      )}

      {other.length > 0 && (
        <div className="cut-detail-panel">
          <h3>{t('other')}</h3>
          <CutList cuts={other} />
        </div>
      )}
    </div>
  );
}

export function CutExplorer({
  catalog,
  media,
}: {
  catalog: CatalogPreview;
  media: Readonly<Record<string, SpeciesMedia>>;
}) {
  const t = useTranslations('Cuts');
  const [choice, setChoice] = useState<{ slug: string; previous: string | null }>({
    slug: catalog.species[0]?.slug ?? '',
    previous: null,
  });
  const active = catalog.species.find((species) => species.slug === choice.slug);
  const shortName = (species: CatalogSpecies) =>
    isAnimal(species.slug) ? t(`animal.${species.slug}`) : species.name;

  const status = !catalog.live
    ? t('offline')
    : active && active.cuts.length === 0
      ? t('nothingYet')
      : t('liveNote');

  return (
    <div className="cut-explorer">
      <Tabs.Root
        value={choice.slug}
        onValueChange={(slug) => {
          setChoice((current) => ({ slug, previous: current.slug }));
          announceChoice();
        }}
      >
        <Tabs.List aria-label={t('species')} className="cut-species">
          {catalog.species.map((species) => (
            <Tabs.Trigger key={species.slug} value={species.slug}>
              {shortName(species)}
            </Tabs.Trigger>
          ))}
        </Tabs.List>
        {catalog.species.map((species) => {
          const own = media[species.slug];
          return (
            <Tabs.Content key={species.slug} value={species.slug} className="cut-panel">
              {own && (
                <SpeciesPanel
                  species={species}
                  shortName={shortName(species)}
                  media={own}
                  underlay={(choice.previous && media[choice.previous]) || null}
                  connected={catalog.live}
                />
              )}
            </Tabs.Content>
          );
        })}
      </Tabs.Root>
      <p className="cut-note">
        {catalog.live && active && active.cuts.length > 0 && (
          <span className="live-dot" aria-hidden="true" />
        )}
        {status}
      </p>
    </div>
  );
}
