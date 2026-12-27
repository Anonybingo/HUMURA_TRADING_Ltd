/**
 * The cuts of each meat and where their pins sit on the species photograph. Each region matches
 * products by their `cut_zone_key`; anything that matches no region is listed separately.
 *
 * Pin positions are percentages of the 4:3 photo frame, for a side view with the animal facing left and
 * framed as described in docs/IMAGE_ASSETS.md. A photo framed differently can override them without a
 * code change (public/images/species/hotspots.json).
 */
import type { Messages } from '@/messages/en';
import type { CatalogCut } from './schema';

export type RegionLabel = keyof Messages['Cuts']['region'];

export type Point = readonly [x: number, y: number];

export type CutRegion = {
  id: string;
  label: RegionLabel;
  /** `cut_zone_key` values that belong to this region. */
  keys: readonly string[];
  /** Default pin position, in percent of the frame. */
  at: Point;
};

const region = (
  id: string,
  keys: readonly string[],
  at: Point,
  label: RegionLabel = id as RegionLabel,
): CutRegion => ({ id, label, keys, at });

const beef: readonly CutRegion[] = [
  region('chuck', ['chuck', 'blade'], [34, 40]),
  region('ribeye', ['ribeye', 'rib'], [49, 35]),
  region('sirloin', ['sirloin', 'fillet', 'rump'], [63, 35]),
  region('round', ['round', 'topside', 'silverside'], [77, 43]),
  region('brisket', ['brisket'], [32, 61]),
  region('ribs', ['ribs', 'short_ribs', 'plate'], [50, 56]),
  region('shank', ['shank'], [37, 74]),
];

/** Goat and sheep share their cuts; only the pin positions differ. */
const smallRuminant = (pins: Record<string, Point>): readonly CutRegion[] => [
  region('neck', ['neck'], pins.neck!),
  region('shoulder', ['shoulder', 'blade'], pins.shoulder!),
  region('rack', ['rack', 'ribs', 'rib', 'chops'], pins.rack!),
  region('loin', ['loin', 'sirloin'], pins.loin!),
  region('leg', ['leg'], pins.leg!),
  region('breast', ['breast', 'flank'], pins.breast!),
  region('shank', ['shank'], pins.shank!),
];

const goat = smallRuminant({
  neck: [27, 33],
  shoulder: [37, 46],
  rack: [48, 42],
  loin: [60, 42],
  leg: [74, 48],
  breast: [47, 60],
  shank: [38, 74],
});

const mutton = smallRuminant({
  neck: [27, 39],
  shoulder: [37, 46],
  rack: [49, 40],
  loin: [61, 40],
  leg: [75, 48],
  breast: [47, 61],
  shank: [39, 75],
});

const pork: readonly CutRegion[] = [
  region('shoulder', ['shoulder', 'butt'], [33, 46]),
  region('loin', ['loin', 'chops'], [53, 34]),
  region('ribs', ['ribs', 'spare_ribs'], [47, 52]),
  region('belly', ['belly'], [59, 64]),
  region('ham', ['ham', 'leg'], [76, 46]),
  region('hock', ['hock'], [74, 72]),
];

const poultry: readonly CutRegion[] = [
  region('back', ['back'], [58, 37]),
  region('breast', ['breast', 'fillet'], [36, 57], 'chickenBreast'),
  region('wing', ['wing', 'wings'], [53, 50]),
  region('thigh', ['thigh', 'leg'], [62, 63]),
  region('drumstick', ['drumstick'], [56, 75]),
];

/** Keyed by `meat_types.slug`. A meat without regions is shown as a plain list. */
export const CUT_REGIONS: Readonly<Record<string, readonly CutRegion[]>> = {
  beef,
  goat,
  mutton,
  pork,
  poultry,
};

/** Sorts listed cuts into regions; the rest (offal, bones, whole birds and so on) go to `other`. */
export function groupCuts(
  regions: readonly CutRegion[] | undefined,
  cuts: readonly CatalogCut[],
): { byRegion: Map<string, CatalogCut[]>; other: CatalogCut[] } {
  const byRegion = new Map<string, CatalogCut[]>();
  const other: CatalogCut[] = [];
  for (const cut of cuts) {
    const match = regions?.find((candidate) => candidate.keys.includes(cut.key));
    if (match) byRegion.set(match.id, [...(byRegion.get(match.id) ?? []), cut]);
    else other.push(cut);
  }
  return { byRegion, other };
}
