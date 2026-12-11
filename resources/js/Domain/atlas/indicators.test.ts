import { describe, expect, it } from 'vitest';
import { formatCompact, formatNumber } from '@/Lib/number';
import { citationNumbers, periodAr } from './datasets';
import { classOf, figureText, legendOf, rankOf, swatchFor, swatchOf, unitOf, type AtlasIndicator } from './indicators';

const population: AtlasIndicator = {
  key: 'population_total', group: 'population', source: 'dtm-baseline', label_ar: 'عدد السكان (تقدير)', unit_ar: 'نسمة',
  kind: 'count', scale: 'sequential', breaks: { governorate: [1_100_000, 1_400_000, 1_600_000, 2_300_000], district: [3, 4, 6] }, decimals: 0,
};
const rainfall: AtlasIndicator = {
  key: 'rainfall_pct_normal', group: 'climate', source: 'wfp-rainfall', label_ar: 'الهطول مقارنةً بالمعدل', unit_ar: '%',
  kind: 'percent_of_normal', scale: 'diverging', breaks: { governorate: [60, 85, 115, 140], district: [60, 85, 115, 140] }, decimals: 0,
};
const aqi: AtlasIndicator = {
  key: 'us_aqi', group: 'climate', source: 'open-meteo-air', label_ar: 'جودة الهواء', unit_ar: 'مؤشر AQI الأمريكي',
  kind: 'aqi', scale: 'categorical', breaks: { governorate: [51, 101, 151, 201, 301], district: [51, 101, 151, 201, 301] }, decimals: 0,
};
const temperature: AtlasIndicator = {
  key: 'temperature_now_c', group: 'climate', source: 'open-meteo-weather', label_ar: 'الحرارة الآن', unit_ar: '°م',
  kind: 'celsius_now', scale: 'diverging', breaks: { governorate: [5, 15, 25, 35], district: [5, 15, 25, 35] }, decimals: 0,
};

describe('classOf', () => {
  it('counts the breaks a value reaches, a value on a break going to the class above', () => {
    expect(classOf(10, [60, 85, 115, 140])).toBe(0);
    expect(classOf(60, [60, 85, 115, 140])).toBe(1);
    expect(classOf(139.9, [60, 85, 115, 140])).toBe(3);
    expect(classOf(500, [60, 85, 115, 140])).toBe(4);
  });

  it('puts an AQI reading in its US category', () => {
    expect(classOf(50, aqi.breaks!.governorate)).toBe(0);
    expect(classOf(51, aqi.breaks!.governorate)).toBe(1);
    expect(classOf(301, aqi.breaks!.governorate)).toBe(5);
  });

  it('has no class without a value: missing is never zero', () => {
    expect(classOf(undefined, [1, 2])).toBeNull();
    expect(classOf(null, [1, 2])).toBeNull();
    expect(classOf(Number.NaN, [1, 2])).toBeNull();
  });
});

describe('the legend and the fills', () => {
  it('come from the same breaks, one legend entry per class', () => {
    const entries = legendOf(population, 'governorate');
    expect(entries).toHaveLength(5);
    for (const [cls, value] of [500_000, 1_200_000, 1_500_000, 2_000_000, 5_900_000].entries()) {
      expect(swatchFor(population, 'governorate', value)).toEqual(entries[cls].swatch);
    }
    expect(entries.map((entry) => entry.label)).toEqual([
      'أقل من 1.1 مليون',
      '1.1 مليون – 1.4 مليون',
      '1.4 مليون – 1.6 مليون',
      '1.6 مليون – 2.3 مليون',
      '2.3 مليون فأكثر',
    ]);
  });

  it('spreads fewer classes over the whole ramp, keeping the top class the strongest', () => {
    expect(legendOf(population, 'district').map((entry) => entry.swatch.fill)).toEqual([
      'fill-atlas-seq-1', 'fill-atlas-seq-2', 'fill-atlas-seq-4', 'fill-atlas-seq-5',
    ]);
  });

  it('hatches no data', () => {
    expect(swatchFor(population, 'governorate', undefined).fill).toBe('fill-atlas-none');
    expect(swatchOf(population, null, 5).bg).toBe('bg-atlas-none');
  });

  it('names rainfall against normal and the AQI categories', () => {
    expect(legendOf(rainfall, 'governorate').map((entry) => entry.name)).toEqual([
      'أجفّ بكثير من المعدل', 'أجفّ من المعدل', 'قريب من المعدل', 'أرطب من المعدل', 'أرطب بكثير من المعدل',
    ]);
    const categories = legendOf(aqi, 'governorate');
    expect(categories).toHaveLength(6);
    expect(categories[0]).toMatchObject({ name: 'جيدة', label: '0–50' });
    expect(categories[5]).toMatchObject({ name: 'خطرة', label: '301 فأكثر' });
  });

  it('draws cold in the wet colours and heat in the dry ones', () => {
    expect(swatchFor(temperature, 'governorate', -2).fill).toBe('fill-atlas-div-wet-2');
    expect(swatchFor(temperature, 'governorate', 40).fill).toBe('fill-atlas-div-dry-2');
    expect(swatchFor(rainfall, 'governorate', 40).fill).toBe('fill-atlas-div-dry-2');
  });
});

describe('figures', () => {
  it('writes counts compactly or in full, and signs travel with the digits', () => {
    expect(figureText(5_912_345, population, true)).toBe('5.9 مليون');
    expect(figureText(312_400, population, true)).toBe('312 ألف');
    expect(figureText(5_912_345, population)).toBe('5,912,345');
    expect(figureText(84.6, rainfall)).toBe('85%');
    expect(figureText(18.4, temperature)).toBe('18°');
    expect(unitOf(population)).toBe('نسمة');
    expect(unitOf(rainfall)).toBe('');
  });

  it('formats with Western digits whatever the locale', () => {
    expect(formatNumber(1234567.25)).toBe('1,234,567.25');
    expect(formatNumber(null)).toBe('');
    expect(formatCompact(999_999)).toEqual({ value: '1', word: 'مليون' });
    expect(formatCompact(950)).toEqual({ value: '950', word: '' });
  });

  it('ranks the units that have a value, highest first', () => {
    const values = { a: 10, b: 30, c: 20 };
    expect(rankOf('c', ['a', 'b', 'c', 'd'], values)).toEqual({ rank: 2, of: 3 });
    expect(rankOf('d', ['a', 'b', 'c', 'd'], values)).toBeNull();
  });
});

describe('sources', () => {
  it('words reference periods in Syrian month names', () => {
    expect(periodAr('2026-09')).toBe('أيلول 2026');
    expect(periodAr('2025-07-30')).toBe('30 تموز 2025');
    expect(periodAr('2026-09-01/2026-11-30')).toBe('1 أيلول 2026 – 30 تشرين الثاني 2026');
    expect(periodAr('round-20')).toBe('round-20');
  });

  it('numbers the datasets in citation order, then the live sources', () => {
    const dataset = (source: string) => ({ source }) as Parameters<typeof citationNumbers>[0][number];
    const numbers = citationNumbers([dataset('admin-divisions'), dataset('wfp-rainfall'), dataset('dtm-baseline')]);
    expect([...numbers.entries()]).toEqual([
      ['dtm-baseline', 1], ['wfp-rainfall', 2], ['admin-divisions', 3], ['open-meteo-weather', 4], ['open-meteo-air', 5],
    ]);
  });
});
