/**
 * Which photographs exist in public/images/species and where the cut pins sit on them. next.config.ts
 * lists the folder at build time, so adding a photo needs no code change. See docs/IMAGE_ASSETS.md.
 */
import { z } from '@/lib/zod';
import { CUT_REGIONS, type Point } from './cuts';

export const PHOTO_PATH = '/images/species';

/** The database calls sheep meat `mutton`; its photo is simply `sheep`. */
const FILE_NAME: Readonly<Record<string, string>> = { mutton: 'sheep' };

/** Preferred first when the same name exists in several formats. */
const FORMATS = ['avif', 'webp', 'jpg', 'jpeg', 'png'];

export type SpeciesMedia = {
  /** Public URL of the photograph, or null while it is missing. */
  photo: string | null;
  /** CSS object-position, for photos that are not exactly 4:3. */
  focus: string;
  /** Pin position per region id, in percent of the frame. */
  pins: Record<string, Point>;
  /** Optional close-up per region id (`beef-ribeye.webp`). */
  closeUps: Record<string, string>;
};

const percent = z.number().min(0).max(100);
const point = z.tuple([percent, percent]);
const fileList = z.array(z.string().max(120));
const overrideFile = z.record(
  z.string(),
  z.object({ focus: point.optional(), pins: z.record(z.string(), point).optional() }),
);

function read<T>(schema: z.ZodType<T>, json: string | undefined, empty: T): T {
  if (!json) return empty;
  try {
    return schema.parse(JSON.parse(json));
  } catch (error) {
    console.warn('[species media] ignored an invalid build input', error);
    return empty;
  }
}

function find(files: readonly string[], name: string): string | null {
  for (const format of FORMATS) {
    const file = files.find((candidate) => candidate.toLowerCase() === `${name}.${format}`);
    if (file) return `${PHOTO_PATH}/${encodeURIComponent(file)}`;
  }
  return null;
}

/** `filesJson` and `overridesJson` are the SPECIES_PHOTOS and SPECIES_HOTSPOTS build values. */
export function speciesMedia(
  slugs: readonly string[],
  filesJson: string | undefined,
  overridesJson: string | undefined,
): Record<string, SpeciesMedia> {
  const files = read(fileList, filesJson, []);
  const custom = read(overrideFile, overridesJson, {});

  return Object.fromEntries(
    slugs.map((slug) => {
      const name = FILE_NAME[slug] ?? slug;
      const regions = CUT_REGIONS[slug] ?? [];
      const own = custom[name] ?? custom[slug];
      const [focusX, focusY] = own?.focus ?? [50, 50];
      const media: SpeciesMedia = {
        photo: find(files, name),
        focus: `${focusX}% ${focusY}%`,
        pins: Object.fromEntries(
          regions.map((region) => [region.id, own?.pins?.[region.id] ?? region.at]),
        ),
        closeUps: Object.fromEntries(
          regions.flatMap((region) => {
            const url = find(files, `${name}-${region.id}`);
            return url ? [[region.id, url]] : [];
          }),
        ),
      };
      return [slug, media];
    }),
  );
}
