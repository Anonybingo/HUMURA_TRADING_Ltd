import { describe, expect, it } from 'vitest';
import { formatKg, formatNumber, formatRwf, formatTempRange } from './format';

const nbsp = '\u00a0';
const thin = '\u202f';

describe('format', () => {
  it('formats francs per locale', () => {
    expect(formatRwf(1250000, 'en')).toBe(`RWF${nbsp}1,250,000`);
    expect(formatRwf(1250000, 'rw')).toBe(`RWF${nbsp}1,250,000`);
    expect(formatRwf(1250000, 'fr')).toBe(`1${thin}250${thin}000${nbsp}RWF`);
    expect(formatRwf(-2000, 'en')).toBe(`RWF${nbsp}-2,000`);
  });

  it('refuses fractional francs', () => {
    expect(() => formatRwf(10.5, 'en')).toThrow(RangeError);
  });

  it('keeps grams and drops trailing zeros', () => {
    expect(formatKg(12.375, 'en')).toBe(`12.375${nbsp}kg`);
    expect(formatKg(3, 'fr')).toBe(`3${nbsp}kg`);
    expect(formatKg(12.5, 'fr')).toBe(`12,5${nbsp}kg`);
  });

  it('never prints a negative zero', () => {
    expect(formatNumber(-0.0001, 'en', 3)).toBe('0');
  });

  it('formats a temperature range', () => {
    expect(formatTempRange(0, 4, 'en')).toBe(`0–4${nbsp}°C`);
  });
});
