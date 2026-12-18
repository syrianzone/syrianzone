import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import manifest from '../../../../data/atlas-nights.json';
import lookup from '../../../../data/atlas-nights-places.json';
import { codesForMonth, decodeGrids, nightsTimeline, radianceTrend, sameMonthAcrossYears } from './nights';
import { compareNights, NIGHT_CLASSES, thresholdBins } from './nightsComparison';
import { expandNightsPlaces, loadNightsPlaces, maskNightCodes, regionalReading, regionalSeries, shareDelta } from './nightsPlaces';
import { NIGHTS_NATIONAL_CROP, nightsFocusCrop } from './nightsMap';
import { GOVERNORATE_SHAPES } from './geometry';

describe('night lights by governorate', () => {
  it('reconciles all October classes across the 14 places, including the Aleppo comparison', () => {
    const grids = decodeGrids(manifest, readFileSync('public/assets/atlas/nights/grid.bin'));
    const offsets = expandNightsPlaces(lookup, manifest.grid);
    const bins = thresholdBins(manifest.lut.values);
    const frame = (ym: string) => {
      const index = manifest.months.findIndex((month) => month.ym === ym);
      return { index, month: manifest.months[index], codes: codesForMonth(grids, manifest, index) };
    };
    const a = frame('2012-10');
    const b = frame('2026-10');
    const syria = compareNights(a, b, bins);
    const regional = [...offsets.values()].map((cells) => compareNights(a, b, bins, cells));
    for (const category of NIGHT_CLASSES) {
      expect(regional.reduce((sum, result) => sum + result.counts[category], 0)).toBe(syria.counts[category]);
    }

    const aleppo = offsets.get('aleppo')!;
    const series = regionalSeries(grids, manifest, 'aleppo', aleppo);
    expect(regionalSeries(grids, manifest, 'aleppo', aleppo)).toBe(series);
    expect(series[a.index].mean).toBeCloseTo(0.8647, 4);
    expect(series[b.index].mean).toBeCloseTo(0.9564, 4);
    const result = compareNights(a, b, bins, aleppo);
    expect(result).toMatchObject({
      total: 1260, counts: { bOnly: 194, aOnly: 92, both: 362, neither: 581, uncertain: 31, missing: 0 },
    });
    expect(compareNights(b, a, bins, aleppo).counts).toEqual({ ...result.counts, bOnly: 92, aOnly: 194 });
    expect(maskNightCodes(a.codes, aleppo).filter((code) => code !== 255)).toHaveLength(1260);
  });

  it('keeps true zero, uncertainty and missing readings distinct', () => {
    const { values } = manifest.lut;
    const bins = thresholdBins(values);
    expect(regionalReading(Uint8Array.of(0, 99, 100, 255), [0, 1, 2, 3], values, bins)).toEqual({
      mean: (values[99] + values[100]) / 3, max: values[100], lit: [1 / 3, 2 / 3], valid: 3, coverage: 0.75, total: 4,
    });
    expect(regionalReading(Uint8Array.of(255), [0], values, bins)).toEqual({
      mean: null, max: null, lit: null, valid: 0, coverage: 0, total: 1,
    });
    const delta = shareDelta([0.3, 0.5], [0.4, 0.6]);
    expect(delta[0]).toBeCloseTo(-10);
    expect(delta[1]).toBeCloseTo(30);
  });

  it('includes 15 Octobers in order and leaves a labelled year slot when a month is missing', () => {
    const entries = nightsTimeline(manifest.months);
    const years = sameMonthAcrossYears(entries, 10);
    expect(years).toHaveLength(15);
    expect(years.every(({ entry }) => entry?.month.month === 10)).toBe(true);
    expect(sameMonthAcrossYears(entries.filter(({ month }) => month.ym !== '2020-10'), 10)[8])
      .toEqual({ year: 2020, entry: undefined });
    const trend = radianceTrend(entries.slice(0, 3), [1, null, 2]);
    expect(trend.points[1]).toBeNull();
    expect(trend.points[2]?.beginsSegment).toBe(true);
  });

  it('bounds every governorate crop inside the national view and caps its enlargement', () => {
    const national = NIGHTS_NATIONAL_CROP;
    expect(nightsFocusCrop(national)).toBe(national);
    expect(national.w / nightsFocusCrop(national, 'damascus').w).toBe(3);
    for (const [slug, { focus }] of GOVERNORATE_SHAPES) {
      const crop = nightsFocusCrop(national, slug);
      expect(crop.x).toBeGreaterThanOrEqual(national.x);
      expect(crop.y).toBeGreaterThanOrEqual(national.y);
      expect(crop.x + crop.w).toBeLessThanOrEqual(national.x + national.w);
      expect(crop.y + crop.h).toBeLessThanOrEqual(national.y + national.h);
      expect(crop.x).toBeLessThanOrEqual(focus.x);
      expect(crop.y).toBeLessThanOrEqual(focus.y);
      expect(crop.x + crop.w).toBeGreaterThanOrEqual(focus.x + focus.w);
      expect(crop.y + crop.h).toBeGreaterThanOrEqual(focus.y + focus.h);
    }
  });

  it('rejects invalid signatures/runs and allows a failed lookup to retry and cache', async () => {
    expect(() => expandNightsPlaces(lookup, { ...manifest.grid, west: 0 })).toThrow(/does not match/);
    expect(() => expandNightsPlaces({ ...lookup, runs: [[1, 2, 0], [2, 1, 0]] }, manifest.grid)).toThrow(/invalid.*run/i);
    const retry = vi.fn().mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce({ ok: true, json: async () => lookup });
    vi.stubGlobal('fetch', retry);
    try {
      const grid = { ...manifest.grid };
      await expect(loadNightsPlaces(grid, true)).rejects.toThrow(/request failed/);
      const recovered = loadNightsPlaces(grid, true);
      expect((await recovered).get('damascus')).toHaveLength(6);
      expect(loadNightsPlaces(grid, false)).toBe(recovered);
      expect(retry).toHaveBeenCalledTimes(2);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
