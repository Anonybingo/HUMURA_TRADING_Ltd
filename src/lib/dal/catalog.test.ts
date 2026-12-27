import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FALLBACK_ROWS } from '@/lib/catalog/schema';

const env = vi.hoisted(() => ({
  publicEnv: { supabase: null as { url: string; key: string } | null },
}));
const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/lib/env', () => env);
vi.mock('@supabase/supabase-js', () => ({ createClient: vi.fn(() => ({ rpc })) }));

const { getCatalogPreview } = await import('./catalog');
const config = { url: 'http://127.0.0.1:1', key: 'sb_publishable_test' };

describe('getCatalogPreview', () => {
  beforeEach(() => {
    rpc.mockReset();
    env.publicEnv.supabase = config;
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });

  it('returns live species and prices', async () => {
    rpc.mockResolvedValue({ data: FALLBACK_ROWS, error: null });
    const preview = await getCatalogPreview('en');
    expect(rpc).toHaveBeenCalledWith('get_public_catalog_preview');
    expect(preview.live).toBe(true);
    expect(preview.species.map((species) => species.slug)).toEqual([
      'beef',
      'goat',
      'mutton',
      'poultry',
      'pork',
    ]);
  });

  it('falls back without calling anything when Supabase is not configured', async () => {
    env.publicEnv.supabase = null;
    expect((await getCatalogPreview('en')).live).toBe(false);
    expect(rpc).not.toHaveBeenCalled();
  });

  it.each([
    ['a database error', { data: null, error: { code: '42501' } }],
    ['an unexpected shape', { data: { rows: [] }, error: null }],
  ])('falls back on %s', async (_, result) => {
    rpc.mockResolvedValue(result);
    const preview = await getCatalogPreview('rw');
    expect(preview.live).toBe(false);
    expect(preview.species).toHaveLength(FALLBACK_ROWS.length);
  });

  it('falls back when the request throws', async () => {
    rpc.mockRejectedValue(new Error('timeout'));
    expect((await getCatalogPreview('fr')).live).toBe(false);
  });
});
