import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import manifest from '../../../../data/atlas-nights.json';
import { LIT_THRESHOLD, codesForMonth, decodeGrids, nightsTimeline } from './nights';
import { classifyNightPair, compareNights, nightsShareUrl, restoreNightsSelection, shareNightsParams, thresholdBins, formatNightsDelta, defaultReference, updateNightsUrl } from './nightsComparison';

describe('night lights comparison', () => {
  it('reproduces the October example from the shipped grid in either direction', () => {
    const packed = readFileSync('public/assets/atlas/nights/grid.bin');
    expect(packed.length).toBe(manifest.grid.packed_bytes);
    expect(createHash('sha256').update(packed).digest('hex').slice(0, 12)).toBe(manifest.grid.packed_sha256);
    const grids = decodeGrids(manifest, packed);
    expect(grids.length).toBe(manifest.grid.rows * manifest.grid.cols * manifest.months.length);
    const october = (ym: string) => {
      const index = manifest.months.findIndex((month) => month.ym === ym);
      return { codes: codesForMonth(grids, manifest, index), month: manifest.months[index] };
    };
    const a = october('2012-10');
    const b = october('2026-10');
    const bins = thresholdBins(manifest.lut.values);
    const counts = { missing: 0, uncertain: 173, aOnly: 717, bOnly: 598, both: 1842, neither: 8303 };
    expect(compareNights(a, b, bins)).toMatchObject({ counts, common: 11633, total: 11633 });
    expect(compareNights(b, a, bins)).toMatchObject({ counts: { ...counts, aOnly: 598, bOnly: 717 }, common: 11633 });
    expect(formatNightsDelta(b.month.mean_radiance - a.month.mean_radiance)).toBe('−0.0078');
    expect(formatNightsDelta(b.month.mean_radiance - a.month.mean_radiance, 2)).toBe('−0.0078');
  });
});

it('classifies clipped logarithmic bins, including true zero and the uncertain boundary', () => {
  const values = manifest.lut.values;
  expect(Math.sqrt(values[98] * values[99])).toBeCloseTo(0.480, 3);
  expect(Math.sqrt(values[99] * values[100])).toBeCloseTo(0.508, 3);
  const bins = thresholdBins(values);
  expect(bins.slice(0, 99).every((bin) => bin === 'below')).toBe(true);
  expect(bins[99]).toBe('uncertain');
  expect(bins.slice(100, 255).every((bin) => bin === 'above')).toBe(true);
  expect(classifyNightPair(0, 0, bins)).toBe('neither');
  expect(classifyNightPair(254, 254, bins)).toBe('both');
  expect(classifyNightPair(99, 99, bins)).toBe('uncertain');
  expect(classifyNightPair(99, 255, bins)).toBe('missing');

  const valuesWithTie = (first: number) => [0, ...Array.from({ length: 254 }, (_, i) => first * 4 ** i)];
  expect(thresholdBins(valuesWithTie(0.25)).slice(0, 3)).toEqual(['below', 'below', 'above']);
  expect(thresholdBins(valuesWithTie(0.0625)).slice(1, 4)).toEqual(['below', 'uncertain', 'above']);
});

it('counts common valid cells and missing footprint without classifying the exterior', () => {
  const month = { ...manifest.months[0], inside_cells: 3 };
  const a = { codes: Uint8Array.of(0, 100, 255, 255), month };
  const b = { codes: Uint8Array.of(0, 255, 99, 255), month };
  expect(compareNights(a, b, thresholdBins(manifest.lut.values))).toMatchObject({
    counts: { neither: 1, missing: 2 },
    common: 1,
    total: 3,
    differentFootprints: true,
  });
  const missing = { ...a, codes: Uint8Array.of(255, 255, 255, 255) };
  expect(compareNights(a, missing, thresholdBins(manifest.lut.values))).toMatchObject({ common: 0, total: 3 });
  expect(() => compareNights(a, { ...b, month: { ...month, inside_cells: 2 } }, thresholdBins(manifest.lut.values))).toThrow('fixed footprint');
  expect(formatNightsDelta(-0)).toBe('0');
  expect(formatNightsDelta(0.0001)).toBe('+0.0001');
  expect(formatNightsDelta(-0.00001)).toBe('−0.00001');
});

it('keeps reference selection on available calendar dates', () => {
  const entries = nightsTimeline(manifest.months);
  expect(defaultReference(entries, entries.at(-1)!)?.month.ym).toBe('2025-10');
  expect(defaultReference(entries, entries[0])?.month.ym).toBe(entries[1].month.ym);
  expect(defaultReference(entries.slice(-2), entries.at(-1)!)?.month.ym).toBe(entries.at(-2)?.month.ym);
  expect(defaultReference(entries.slice(0, 1), entries[0])).toBeUndefined();
});

it('round trips known dates, clamps integer splits and leaves unrelated live URL fields intact', () => {
  const entries = nightsTimeline(manifest.months);
  const restore = (query: string) => restoreNightsSelection(new URLSearchParams(query), entries);
  const pair = 'month=2026-10&base=2012-10&view=swipe';
  const restored = restore(pair + '&split=40&gov=aleppo&playing=true');
  expect(restored.selection).toEqual({ month: '2026-10', base: '2012-10', view: 'swipe', split: 40, gov: 'aleppo' });
  expect(restore(shareNightsParams(restored.selection).toString())).toEqual(restored);
  expect(restore(pair + '&split=140').selection.split).toBe(100);
  expect(restore(pair + '&split=-15').selection.split).toBe(0);
  expect(restore(pair + '&split=20.1').selection.split).toBe(50);
  expect(restore(pair + '&split=Infinity').selection.split).toBe(50);
  expect(restore('month=1900-10&base=2012-10&view=swipe')).toMatchObject({
    unavailable: true, selection: { month: '2026-10', view: 'single' },
  });
  expect(restore('month=2026-10&base=2026-10&view=swipe').selection.base).toBeUndefined();
  expect(restore('month=2026-10&base=2099-12&view=swipe').selection.base).toBeUndefined();
  expect(restore(pair.replace('swipe', 'other')).selection.view).toBe('single');
  expect(restore(pair + '&gov=stale').selection.gov).toBeUndefined();
  expect(restore('gov=damascus').selection).toMatchObject({ month: '2026-10', gov: 'damascus', view: 'single' });
  expect(restore('').hasSelection).toBe(false);
  const change = restore(pair.replace('swipe', 'change') + '&split=40').selection;
  expect(shareNightsParams(change).toString()).toBe('month=2026-10&base=2012-10&view=change');
  expect(updateNightsUrl('https://syrian.zone/atlas/nights?ref=outside&gov=invalid&split=40#source', change))
    .toBe('https://syrian.zone/atlas/nights?ref=outside&month=2026-10&base=2012-10&view=change#source');
  expect(nightsShareUrl('https://syrian.zone', restored.selection)).toBe('https://syrian.zone/atlas/nights?' + pair + '&split=40&gov=aleppo');
});

it('makes the offline generator and browser consume the shared threshold', () => {
  const generator = readFileSync(new URL('../../../../../scripts/atlas/build-nightlights.py', import.meta.url), 'utf8');
  expect(LIT_THRESHOLD).toBe(0.5);
  expect(generator).toContain('json.loads((ROOT / "resources/data/atlas-nights-settings.json").read_text())["lit_threshold"]');
  const audit = readFileSync(new URL('../../../../../scripts/atlas/nightlights_continuity.py', import.meta.url), 'utf8');
  expect(audit).toContain('read, frame, inside, scopes, overview.LIT_THRESHOLD,');
});

it('preserves the source in new shares and resolves dates only in the active record', () => {
  const historical = nightsTimeline(manifest.months);
  const latest = { ...manifest.months.at(-1)!, ym: '2026-11', month: 11 };
  const noaa = nightsTimeline([latest]);
  const query = new URLSearchParams('month=2026-10&base=2012-10&view=swipe');
  expect(restoreNightsSelection(query, historical, [], 'vnp46a3').selection).toMatchObject({
    series: 'vnp46a3', month: '2026-10', base: '2012-10', view: 'swipe',
  });
  const result = restoreNightsSelection(query, noaa, [], 'vj146a3');
  expect(result.unavailable).toBe(true);
  expect(result.selection).toMatchObject({ series: 'vj146a3', month: '2026-11', view: 'single' });
  expect(shareNightsParams(result.selection).toString()).toBe('series=vj146a3&month=2026-11');
});
