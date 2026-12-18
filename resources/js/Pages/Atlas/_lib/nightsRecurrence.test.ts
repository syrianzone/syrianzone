import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import manifest from '../../../../data/atlas-nights.json';
import places from '../../../../data/atlas-nights-places.json';
import { decodeGrids, nearestNightsMonthOfYear, nightsMonthGroup, nightsTimeline } from './nights';
import { nightsShareUrl, restoreNightsSelection, shareNightsParams, thresholdBins } from './nightsComparison';
import { expandNightsPlaces } from './nightsPlaces';
import { RECURRENCE_CLASSES, classifyNightRecurrence, recurrenceCells, recurrenceCounts, recurrenceLegend } from './nightsRecurrence';

const bins = thresholdBins(manifest.lut.values);
const entries = nightsTimeline(manifest.months);

describe('night light recurrence', () => {
  it('counts October classes from the shipped grid and the same footprint used by the map', () => {
    const grids = decodeGrids(manifest, readFileSync('public/assets/atlas/nights/grid.bin'));
    const group = nightsMonthGroup(entries, 10);
    const territories = expandNightsPlaces(places, manifest.grid);
    const mask = [...territories.values()].flat();
    const cells = recurrenceCells(grids, manifest, 10, group, mask, bins)!;
    const counts = { zero: 7786, rare: 1761, occasional: 867, frequent: 542, all: 397, uncertain: 280, missing: 0 };
    expect(recurrenceCounts(cells, mask)).toEqual(counts);
    expect(Object.values(counts).reduce((sum, count) => sum + count, 0)).toBe(11633);
    expect(recurrenceCells(grids, manifest, 10, group, mask, bins)).toBe(cells);
    const aleppo = territories.get('aleppo')!;
    const regional = Object.values(recurrenceCounts(cells, aleppo));
    expect(regional.reduce((sum, count) => sum + count, 0)).toBe(aleppo.length);
    expect(Object.values(recurrenceCounts(cells, []))).toEqual(Array(7).fill(0));
    expect(cells[0]).toBe(255);
    expect(recurrenceLegend(group.length).map(({ label }) => label)).toEqual(
      ['0', '1–4', '5–9', '10–14', 'كل السنوات (15)', 'بين فئتين', 'بيانات ناقصة'],
    );
  });

  it('limits February and December to the actual published range', () => {
    expect(nightsMonthGroup(entries, 2).map(({ year }) => year)).toEqual(Array.from({ length: 15 }, (_, i) => 2012 + i));
    expect(nightsMonthGroup(entries, 12).at(-1)?.year).toBe(2025);
    expect(nearestNightsMonthOfYear(entries, 2, 2026)?.month.ym).toBe('2026-02');
    expect(nearestNightsMonthOfYear(entries, 12, 2026)?.month.ym).toBe('2025-12');
    const cropped = entries.filter(({ month }) => month.ym >= '2012-03' && month.ym <= '2014-10' && month.ym !== '2013-02');
    expect(nightsMonthGroup(cropped, 2).map(({ year, entry }) => [year, Boolean(entry)])).toEqual([[2013, false], [2014, true]]);
    expect(nightsMonthGroup(cropped, 2, [{ ym: '2012-02' }])[0]).toEqual({ year: 2012, entry: undefined });
  });

  it('assigns a missing interior year to every inside cell and leaves the exterior empty', () => {
    const cropped = entries.slice(0, 25).filter(({ month }) => month.ym !== '2013-01');
    const group = nightsMonthGroup(cropped, 1);
    const grids = new Uint8Array(75);
    const fixture = { ...manifest, grid: { ...manifest.grid, bytes_per_month: 3 } };
    expect(recurrenceCells(grids, fixture, 1, group, [1, 2], bins)).toEqual(Uint8Array.of(255, 6, 6));
    expect(recurrenceCells(grids, fixture, 1, group.slice(0, 1), [1, 2], bins)).toBeUndefined();
    expect(recurrenceCells(grids, fixture, 1, group, [], bins)).toEqual(Uint8Array.of(255, 255, 255));
  });

  it('uses the class interval and gives missing observations precedence', () => {
    const category = (...codes: number[]) => RECURRENCE_CLASSES[classifyNightRecurrence(
      codes.map((code) => Uint8Array.of(code)), 0, bins,
    )];
    expect(category(0, 100)).toBe('occasional');
    expect(category(100, 100)).toBe('all');
    expect(category(99, 99)).toBe('uncertain');
    expect(category(99, 255)).toBe('missing');
    expect(recurrenceLegend(2).map(({ category }) => category)).toEqual(['zero', 'occasional', 'all', 'uncertain', 'missing']);
    for (const lit of [0, 4, 9, 14]) {
      expect(category(...Array(lit).fill(100), 99, ...Array(14 - lit).fill(0))).toBe('uncertain');
    }
    expect(category(100, 99, ...Array(13).fill(0))).toBe('rare');
    expect(category(...Array(5).fill(100), 99, ...Array(9).fill(0))).toBe('occasional');
    expect(category(...Array(10).fill(100), 99, ...Array(4).fill(0))).toBe('frequent');
  });

  it('round trips the month and place without comparison fields', () => {
    const restore = (query: string) => restoreNightsSelection(new URLSearchParams(query), entries);
    const query = 'month=2026-10&view=recurrence&gov=aleppo';
    const { selection } = restore(query + '&base=2012-10&split=33');
    expect(selection).toEqual({ month: '2026-10', view: 'recurrence', split: 50, gov: 'aleppo' });
    expect(shareNightsParams(selection).toString()).toBe(query);
    expect(nightsShareUrl('https://syrian.zone', selection)).toBe('https://syrian.zone/atlas/nights?' + query);
    expect(restore('month=1900-10&view=recurrence')).toMatchObject({
      unavailable: true, selection: { month: '2026-10', view: 'single' },
    });
    expect(restoreNightsSelection(new URLSearchParams('view=recurrence'), entries.slice(-1)).selection.view).toBe('single');
  });
});
