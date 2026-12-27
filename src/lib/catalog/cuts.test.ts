import { describe, expect, it } from 'vitest';
import en from '@/messages/en';
import { CUT_REGIONS, groupCuts } from './cuts';
import type { CatalogCut } from './schema';

const cut = (key: string): CatalogCut => ({
  key,
  name: key,
  priceRwf: 1000,
  availability: 'in_stock',
});

describe('cut regions', () => {
  it.each(Object.entries(CUT_REGIONS))('%s has unambiguous, described regions', (_, regions) => {
    const ids = regions.map((region) => region.id);
    expect(new Set(ids).size).toBe(ids.length);

    const keys = regions.flatMap((region) => region.keys);
    expect(new Set(keys).size).toBe(keys.length);

    for (const region of regions) {
      expect(en.Cuts.region[region.label]).toBeTruthy();
      expect(en.Cuts.about[region.label]).toBeTruthy();
    }
  });

  it.each(Object.entries(CUT_REGIONS))('%s pins stay on the photo and apart', (_, regions) => {
    for (const [x, y] of regions.map((region) => region.at)) {
      expect(x).toBeGreaterThanOrEqual(10);
      expect(x).toBeLessThanOrEqual(90);
      // The caption bar covers the bottom of the frame.
      expect(y).toBeGreaterThanOrEqual(15);
      expect(y).toBeLessThanOrEqual(76);
    }
    // In a 4:3 frame a percent of height is three quarters of a percent of width; 9% of a phone-width
    // frame is about 32 px, enough for two fingers to tell the pins apart.
    regions.forEach((a, i) => {
      for (const b of regions.slice(i + 1)) {
        const distance = Math.hypot(a.at[0] - b.at[0], (a.at[1] - b.at[1]) * 0.75);
        expect(distance, `${a.id} and ${b.id}`).toBeGreaterThanOrEqual(9);
      }
    });
  });

  it('offers the beef primals named in the brief', () => {
    expect(CUT_REGIONS.beef?.map((region) => region.id).sort()).toEqual([
      'brisket',
      'chuck',
      'ribeye',
      'ribs',
      'round',
      'shank',
      'sirloin',
    ]);
  });

  it('sorts cuts into regions and keeps the rest', () => {
    const { byRegion, other } = groupCuts(CUT_REGIONS.beef, [
      cut('fillet'),
      cut('sirloin'),
      cut('offal'),
    ]);
    expect(byRegion.get('sirloin')?.map((item) => item.key)).toEqual(['fillet', 'sirloin']);
    expect(other.map((item) => item.key)).toEqual(['offal']);
  });

  it('lists everything as other when a meat has no regions', () => {
    expect(groupCuts(undefined, [cut('leg')]).other).toHaveLength(1);
  });
});
