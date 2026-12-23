import { readFileSync } from 'node:fs';
import { unzlibSync } from 'fflate';
import { afterEach, describe, expect, it, vi } from 'vitest';
import manifest from '../../../../data/atlas-nights.json';
import lookup from '../../../../data/atlas-nights-places.json';
import { codesForMonth, decodeGrids, nightsTimeline, thresholdBit } from './nights';
import { compareNights, thresholdBins } from './nightsComparison';
import { decodeEvidenceAsset, decodeThresholds, loadQuality, loadRegionalEvidence, nightsEvidence, registerNightsGrid } from './nightsEvidence';
import { expandNightsPlaces } from './nightsPlaces';
import { nightsCsv, nightsMonthlyRows } from './nightsCsv';

function readAsset(path: string) {
  return readFileSync(new URL('../../../../../public' + path, import.meta.url));
}

const packed = readAsset('/assets/atlas/nights/grid.bin');
const grids = decodeGrids(manifest, packed);
registerNightsGrid(grids, Uint8Array.from(packed).buffer);
const evidence = nightsEvidence(manifest)!;
const exactBytes = unzlibSync(readAsset(evidence.thresholds.asset));
const thresholds = decodeThresholds(exactBytes, evidence, manifest, grids);
const monthly = (ym: string) => {
  const index = manifest.months.findIndex((month) => month.ym === ym);
  return { codes: codesForMonth(grids, manifest, index), month: manifest.months[index], threshold: thresholds.get(ym) };
};
const places = expandNightsPlaces(lookup, manifest.grid);
const mask = Array.from(places.values()).flat().sort((a, b) => a - b);

afterEach(() => vi.unstubAllGlobals());

describe('Atlas Nights evidence', () => {
  it('resolves January’s ambiguous cells from pre-quantisation outcomes', () => {
    const { codes, threshold } = monthly('2026-01');
    const ambiguous = mask.filter((offset) => codes[offset] === 99);
    expect(ambiguous).toHaveLength(47);
    expect(ambiguous.filter((offset) => thresholdBit(threshold!, offset))).toHaveLength(9);
    expect(mask.filter((offset) => thresholdBit(threshold!, offset))).toHaveLength(1137);
    expect(nightsEvidence({ ...manifest, version: 1 })).toBeUndefined();
  });

  it('uses exact outcomes only when both dates are verified', () => {
    const a = monthly('2012-10');
    const b = monthly('2026-10');
    const bins = thresholdBins(manifest.lut.values);
    expect(compareNights(a, b, bins)).toMatchObject({ exact: true, counts: { uncertain: 0, neither: 8385, both: 1865, aOnly: 751, bOnly: 632 }, common: 11633 });
    expect(compareNights(a, { ...b, threshold: undefined }, bins)).toEqual(
      compareNights({ ...a, threshold: undefined }, { ...b, threshold: undefined }, bins),
    );
  });

  it('rejects reordered dates, nonzero padding, truncated assets and digest mismatches', async () => {
    const stride = 7 + Math.ceil(manifest.grid.bytes_per_month / 8);
    const swapped = exactBytes.slice();
    swapped.set(exactBytes.subarray(stride, 2 * stride), 0);
    swapped.set(exactBytes.subarray(0, stride), stride);
    const padded = exactBytes.slice();
    padded[stride - 1] |= 128;
    expect(() => decodeThresholds(swapped, evidence, manifest, grids)).toThrow('date');
    expect(() => decodeThresholds(padded, evidence, manifest, grids)).toThrow('padding');
    expect(() => decodeThresholds(exactBytes.slice(0, -1), evidence, manifest, grids)).toThrow('size');
    const data = Uint8Array.from(readAsset(evidence.thresholds.asset));
    await expect(decodeEvidenceAsset(data.buffer, evidence.thresholds)).resolves.toEqual(exactBytes);
    await expect(decodeEvidenceAsset(data.slice(0, -1).buffer, evidence.thresholds)).rejects.toThrow('asset');
    data[8] ^= 1;
    await expect(decodeEvidenceAsset(data.buffer, evidence.thresholds)).rejects.toThrow('asset');
  });

  it('reconciles quality counts across the governorates and exports the precise regional series', async () => {
    vi.stubGlobal('fetch', vi.fn(async (path: string) => new Response(Uint8Array.from(readAsset(path)))));
    const ym = '2026-01';
    const quality = await loadQuality(grids, evidence, ym, monthly(ym).codes, mask, places);
    expect(quality.noGood.size).toBe(7);
    expect(quality.total).toEqual([1066148, 1208, 928, 2, 0]);
    expect(quality.total.map((_, i) => Array.from(quality.regional.values()).reduce((sum, row) => sum + row[i], 0))).toEqual(quality.total);
    const regional = await loadRegionalEvidence(grids, evidence, manifest, places);
    expect(Array.from(regional.keys())).toEqual(evidence.dates);
    const reading = regional.get(ym)?.get('aleppo');
    expect(reading?.method).toBe('prequantized_grid');
    const date = nightsTimeline(manifest.months).find((entry) => entry.month.ym === ym)!;
    const series = manifest.months.map(() => reading!);
    expect(nightsCsv(nightsMonthlyRows([date], series), manifest, 'aleppo')?.contents)
      .toContain(`aleppo,${ym},prequantized_grid,${reading?.mean},${reading?.max},${reading?.lit?.[0]},,,0.5,`);
  });
});
