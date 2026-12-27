import { describe, expect, it } from 'vitest';
import { FALLBACK_ROWS, previewRows, toCatalog } from './schema';

const row = {
  species: 'beef',
  name_en: 'Beef',
  name_rw: "Inyama y'inka",
  name_fr: 'Bœuf',
  temp_min_c: 0,
  temp_max_c: 4,
  cuts: [
    {
      cut_key: 'sirloin',
      name_en: 'Sirloin',
      name_rw: 'Sirloin',
      name_fr: 'Surlonge',
      retail_price_rwf: 7500,
      availability: 'low',
    },
  ],
};

describe('catalog preview schema', () => {
  it('keeps only the fields the page renders', () => {
    const parsed = previewRows.parse([
      { ...row, cost_price_rwf: 1, cuts: [{ ...row.cuts[0], available_kg: 12.5 }] },
    ]);
    expect(JSON.stringify(parsed)).not.toMatch(/cost_price|available_kg/);
  });

  it.each([
    ['a negative price', { retail_price_rwf: -1 }],
    ['a fractional price', { retail_price_rwf: 10.5 }],
    ['an unknown availability', { availability: 'plenty' }],
    ['an unsafe key', { cut_key: 'sirloin"><img' }],
  ])('rejects %s', (_, change) => {
    const bad = [{ ...row, cuts: [{ ...row.cuts[0], ...change }] }];
    expect(previewRows.safeParse(bad).success).toBe(false);
  });

  it('picks names in the reader’s language', () => {
    const [species] = toCatalog(previewRows.parse([row]), 'fr');
    expect(species?.name).toBe('Bœuf');
    expect(species?.cuts[0]).toEqual({
      key: 'sirloin',
      name: 'Surlonge',
      priceRwf: 7500,
      availability: 'low',
    });
  });

  it('has a valid fallback for when the database cannot be reached', () => {
    expect(previewRows.safeParse(FALLBACK_ROWS).success).toBe(true);
    expect(FALLBACK_ROWS.every((species) => species.cuts.length === 0)).toBe(true);
  });
});
