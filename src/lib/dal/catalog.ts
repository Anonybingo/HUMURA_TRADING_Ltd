import 'server-only';
import { createClient } from '@supabase/supabase-js';
import type { AppLocale } from '@/i18n/routing';
import { publicEnv } from '@/lib/env';
import { FALLBACK_ROWS, previewRows, toCatalog, type CatalogPreview } from '@/lib/catalog/schema';

/** How long a fetched preview is reused before the page is rebuilt with fresh stock levels. */
export const CATALOG_REVALIDATE_SECONDS = 60;
const TIMEOUT_MS = 4000;

/**
 * Anonymous, read-only catalog preview. No cookies and no session, so the landing page can stay
 * statically generated and revalidated. Failures never break the page: it falls back to species
 * without prices.
 */
export async function getCatalogPreview(locale: AppLocale): Promise<CatalogPreview> {
  const fallback: CatalogPreview = { live: false, species: toCatalog(FALLBACK_ROWS, locale) };
  const config = publicEnv.supabase;
  if (!config) return fallback;

  try {
    const client = createClient(config.url, config.key, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: {
        fetch: (input, init) =>
          fetch(input, {
            ...init,
            next: { revalidate: CATALOG_REVALIDATE_SECONDS },
            signal: AbortSignal.timeout(TIMEOUT_MS),
          }),
      },
    });
    const { data, error } = await client.rpc('get_public_catalog_preview');
    if (error) throw new Error(error.code || 'rpc_error');
    const rows = previewRows.safeParse(data);
    if (!rows.success) throw new Error('unexpected_shape');
    return { live: true, species: toCatalog(rows.data, locale) };
  } catch (cause) {
    console.error(
      'catalog preview unavailable:',
      cause instanceof Error ? cause.message : 'unknown error',
    );
    return fallback;
  }
}
