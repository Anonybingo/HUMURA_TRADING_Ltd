'use client';

/**
 * The photograph of one meat, framed like a specimen on a drawing, with a reticle pin on each cut.
 * Choosing a cut locks hairlines on it and dims the rest of the picture. The pins are a pointer
 * shortcut; the cut buttons under the frame are the accessible control, so the pins stay out of the tab
 * order and the accessibility tree. Add `?calibrate` to the address to read pin positions off a photo.
 */
import Image from 'next/image';
import { useTranslations } from 'next-intl';
import {
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
} from 'react';
import type { CutRegion, Point } from '@/lib/catalog/cuts';
import type { SpeciesMedia } from '@/lib/catalog/media';
import { useHoverIntent } from './use-hover-intent';

/** The width the frame takes: the story column on wide screens, the screen on narrow ones. */
export const PHOTO_SIZES = '(min-width: 1024px) 34rem, calc(100vw - 2rem)';

const noSubscription = () => () => {};
const wantsCalibration = () => new URLSearchParams(window.location.search).has('calibrate');
const percent = (value: number) => Math.round(value * 10) / 10;

/**
 * One picture: the photograph, or a studio backdrop while it is missing. `label` is null for the
 * outgoing picture under a crossfade, which is decoration only.
 */
function Picture({
  media,
  label,
  entering = false,
}: {
  media: SpeciesMedia;
  label: string | null;
  entering?: boolean;
}) {
  const t = useTranslations('Cuts');
  const [ready, setReady] = useState(false);
  const [broken, setBroken] = useState(false);
  const src = broken ? null : media.photo;

  return (
    <div
      className="showcase-layer"
      data-enter={entering ? (ready || !src ? 'in' : 'wait') : undefined}
      aria-hidden={label === null ? true : undefined}
    >
      {src ? (
        <Image
          src={src}
          alt={label ?? ''}
          fill
          sizes={PHOTO_SIZES}
          className="showcase-photo"
          style={{ objectPosition: media.focus }}
          onLoad={() => setReady(true)}
          onError={() => setBroken(true)}
        />
      ) : (
        <div
          className="showcase-placeholder"
          role={label === null ? undefined : 'img'}
          aria-label={label ?? undefined}
        >
          <span className="showcase-guide" aria-hidden="true" />
          <span className="showcase-soon" aria-hidden="true">
            {t('photoSoon')}
          </span>
        </div>
      )}
    </div>
  );
}

export function SpeciesFrame({
  name,
  media,
  underlay,
  regions,
  selected,
  locked,
  caption,
  onSelect,
  onRelease,
}: {
  name: string;
  media: SpeciesMedia;
  /** The picture being replaced, kept underneath while the new one fades in. */
  underlay: SpeciesMedia | null;
  regions: readonly CutRegion[];
  selected: CutRegion | undefined;
  locked: boolean;
  caption: ReactNode;
  onSelect: (id: string) => void;
  onRelease: () => void;
}) {
  const t = useTranslations('Cuts');
  const calibrate = useSyncExternalStore(noSubscription, wantsCalibration, () => false);
  const [probe, setProbe] = useState<Point | null>(null);
  const hover = useHoverIntent();

  const pinOf = (region: CutRegion) => media.pins[region.id] ?? region.at;
  const target = selected ? pinOf(selected) : undefined;
  const style = target
    ? ({ '--pin-x': `${target[0]}%`, '--pin-y': `${target[1]}%` } as CSSProperties)
    : undefined;

  const clickFrame = (event: MouseEvent<HTMLDivElement>) => {
    if (!calibrate) return onRelease();
    const box = event.currentTarget.getBoundingClientRect();
    setProbe([
      percent(((event.clientX - box.left) / box.width) * 100),
      percent(((event.clientY - box.top) / box.height) * 100),
    ]);
  };

  return (
    <div className="showcase">
      <div
        className="showcase-frame"
        data-locked={locked && target ? '' : undefined}
        style={style}
        onClick={clickFrame}
      >
        {underlay && <Picture key="under" media={underlay} label={null} />}
        <Picture
          key="current"
          media={media}
          label={t('photoAlt', { name })}
          entering={underlay !== null}
        />
        <span className="showcase-spotlight" aria-hidden="true" />
        <span className="showcase-cross-v" aria-hidden="true" />
        <span className="showcase-cross-h" aria-hidden="true" />
        {regions.map((region, index) => {
          const [x, y] = pinOf(region);
          return (
            <button
              key={region.id}
              type="button"
              tabIndex={-1}
              aria-hidden="true"
              className="showcase-pin"
              data-region={region.id}
              data-selected={region.id === selected?.id ? '' : undefined}
              style={{ left: `${x}%`, top: `${y}%`, '--i': index } as CSSProperties}
              onClick={(event) => {
                event.stopPropagation();
                onSelect(region.id);
              }}
              onPointerEnter={(event) => hover.enter(event, () => onSelect(region.id))}
              onPointerLeave={hover.leave}
            />
          );
        })}
        {selected && target && (
          <span
            className="showcase-tag"
            data-below={target[1] < 24 ? '' : undefined}
            aria-hidden="true"
          >
            {t(`region.${selected.label}`)}
          </span>
        )}
        {probe && (
          <span className="showcase-probe" style={{ left: `${probe[0]}%`, top: `${probe[1]}%` }}>
            {`[${probe[0]}, ${probe[1]}]`}
          </span>
        )}
        <div className="showcase-caption">{caption}</div>
      </div>
    </div>
  );
}
