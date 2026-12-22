import type { AppLocale } from '@/i18n/routing';

/**
 * Deterministic number formatting. `Intl` support for Kinyarwanda differs between Node and browsers,
 * which causes hydration mismatches, so grouping and decimals are applied by hand.
 */
const SEPARATORS: Record<AppLocale, { group: string; decimal: string }> = {
  en: { group: ',', decimal: '.' },
  rw: { group: ',', decimal: '.' }, // REVIEW-i18n: confirm the preferred grouping style
  fr: { group: '\u202f', decimal: ',' },
};

export function formatNumber(value: number, locale: AppLocale, maxDecimals = 0): string {
  if (!Number.isFinite(value)) throw new RangeError('value must be finite');
  const { group, decimal } = SEPARATORS[locale];
  const [whole = '0', fraction = ''] = Math.abs(value).toFixed(maxDecimals).split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, group);
  const trimmed = fraction.replace(/0+$/, '');
  const sign = value < 0 && Number(`${whole}.${fraction}`) !== 0 ? '-' : '';
  return `${sign}${grouped}${trimmed ? decimal + trimmed : ''}`;
}

/** Money is stored as whole Rwandan francs (bigint in the database). */
export function formatRwf(amount: number, locale: AppLocale): string {
  if (!Number.isSafeInteger(amount)) throw new RangeError('RWF amounts are whole francs');
  const number = formatNumber(amount, locale);
  return locale === 'fr' ? `${number}\u00a0RWF` : `RWF\u00a0${number}`;
}

/** Weights keep up to three decimals (grams), matching the database columns. */
export function formatKg(kg: number, locale: AppLocale): string {
  return `${formatNumber(kg, locale, 3)}\u00a0kg`;
}

export function formatTempRange(minC: number, maxC: number, locale: AppLocale): string {
  return `${formatNumber(minC, locale, 1)}–${formatNumber(maxC, locale, 1)}\u00a0°C`;
}
