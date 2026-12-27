import { afterEach, describe, expect, it, vi } from 'vitest';
import { CUT_REGIONS } from './cuts';
import { speciesMedia } from './media';

const SLUGS = ['beef', 'mutton', 'pork'];
const files = (...names: string[]) => JSON.stringify(names);

describe('species media', () => {
  afterEach(() => vi.restoreAllMocks());

  it('has no photos, centred framing and default pins for an empty folder', () => {
    const media = speciesMedia(SLUGS, undefined, undefined);
    expect(media.beef?.photo).toBeNull();
    expect(media.beef?.focus).toBe('50% 50%');
    expect(media.beef?.closeUps).toEqual({});
    expect(media.beef?.pins.chuck).toEqual(CUT_REGIONS.beef?.[0]?.at);
  });

  it('finds photos by species, with sheep.* for mutton, preferring the smallest format', () => {
    const media = speciesMedia(SLUGS, files('beef.jpg', 'beef.webp', 'sheep.PNG', 'notes.txt'), '');
    expect(media.beef?.photo).toBe('/images/species/beef.webp');
    expect(media.mutton?.photo).toBe('/images/species/sheep.PNG');
    expect(media.pork?.photo).toBeNull();
  });

  it('finds optional close-ups per cut', () => {
    const media = speciesMedia(SLUGS, files('beef-ribeye.webp', 'beef-nothing.webp'), '');
    expect(media.beef?.closeUps).toEqual({ ribeye: '/images/species/beef-ribeye.webp' });
    expect(media.beef?.photo).toBeNull();
  });

  it('applies hotspot and focus overrides from the folder', () => {
    const custom = JSON.stringify({ sheep: { focus: [40, 60], pins: { leg: [70, 45] } } });
    const media = speciesMedia(SLUGS, files(), custom);
    expect(media.mutton?.focus).toBe('40% 60%');
    expect(media.mutton?.pins.leg).toEqual([70, 45]);
    expect(media.mutton?.pins.neck).toEqual(CUT_REGIONS.mutton?.[0]?.at);
  });

  it('ignores a broken override file instead of failing the build', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    for (const broken of ['{', '{"beef":{"pins":{"chuck":[140,2]}}}']) {
      const media = speciesMedia(SLUGS, files('beef.webp'), broken);
      expect(media.beef?.pins.chuck).toEqual(CUT_REGIONS.beef?.[0]?.at);
      expect(media.beef?.photo).toBe('/images/species/beef.webp');
    }
    expect(console.warn).toHaveBeenCalledTimes(2);
  });
});
