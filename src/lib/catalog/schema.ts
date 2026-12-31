/**
 * Shape of the public catalog preview (`get_public_catalog_preview`). Rows are validated before use and
 * reduced to the few fields the landing page renders; anything else is dropped by zod.
 */
import { z } from '@/lib/zod';
import type { AppLocale } from '@/i18n/routing';

const key = z.string().regex(/^[a-z][a-z0-9_-]{1,31}$/);
const label = z.string().min(1).max(200);

const cutRow = z.object({
  cut_key: key,
  name_en: label,
  name_rw: label,
  name_fr: label,
  retail_price_rwf: z.number().int().nonnegative(),
  availability: z.enum(['in_stock', 'low', 'out']),
});

const speciesRow = z.object({
  species: key,
  name_en: label,
  name_rw: label,
  name_fr: label,
  temp_min_c: z.number(),
  temp_max_c: z.number(),
  cuts: z.array(cutRow).max(100),
});

export const previewRows = z.array(speciesRow).max(50);
export type PreviewRows = z.infer<typeof previewRows>;

export type Availability = 'in_stock' | 'low' | 'out';
export type CatalogCut = {
  key: string;
  name: string;
  priceRwf: number;
  availability: Availability;
};
export type CatalogSpecies = {
  slug: string;
  name: string;
  tempMinC: number;
  tempMaxC: number;
  cuts: CatalogCut[];
};
/** `live: false` means the database could not be read: species are listed without prices or stock. */
export type CatalogPreview = { live: boolean; species: CatalogSpecies[] };

export function toCatalog(rows: PreviewRows, locale: AppLocale): CatalogSpecies[] {
  const nameOf = (row: { name_en: string; name_rw: string; name_fr: string }) =>
    ({ en: row.name_en, rw: row.name_rw, fr: row.name_fr })[locale];

  return rows.map((row) => ({
    slug: row.species,
    name: nameOf(row),
    tempMinC: row.temp_min_c,
    tempMaxC: row.temp_max_c,
    cuts: row.cuts.map((cut) => ({
      key: cut.cut_key,
      name: nameOf(cut),
      priceRwf: cut.retail_price_rwf,
      availability: cut.availability,
    })),
  }));
}

/* Mirrors the active rows of the `meat_types` reference data. Used only when the database is unreachable. */
export const FALLBACK_ROWS: PreviewRows = [
  {
    species: 'beef',
    name_en: 'Beef',
    name_rw: "Inyama y'inka",
    name_fr: 'Bœuf',
    temp_min_c: 0,
    temp_max_c: 4,
    cuts: [],
  },
  {
    species: 'goat',
    name_en: 'Goat (Chevon)',
    name_rw: "Inyama y'ihene", // REVIEW-i18n
    name_fr: 'Chèvre (chevon)',
    temp_min_c: 0,
    temp_max_c: 4,
    cuts: [],
  },
  {
    species: 'mutton',
    name_en: 'Sheep (Mutton)',
    name_rw: "Inyama y'intama", // REVIEW-i18n
    name_fr: 'Mouton',
    temp_min_c: 0,
    temp_max_c: 4,
    cuts: [],
  },
  {
    species: 'poultry',
    name_en: 'Poultry (Chicken)',
    name_rw: "Inyama y'inkoko", // REVIEW-i18n
    name_fr: 'Volaille (poulet)',
    temp_min_c: 0,
    temp_max_c: 2,
    cuts: [],
  },
  {
    species: 'pork',
    name_en: 'Pork',
    name_rw: "Inyama y'ingurube", // REVIEW-i18n
    name_fr: 'Porc',
    temp_min_c: 0,
    temp_max_c: 4,
    cuts: [],
  },
];
