import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import manifest from '../../../../data/atlas-nights.json';
import lookup from '../../../../data/atlas-nights-places.json';
import { codesForMonth, decodeGrids, nightsTimeline } from './nights';
import { cellCalendar, cellOffset, cellSeries, cellValue, nightsCellAt, nightsCellBox, nightsPointerCell } from './nightsHistory';
import { fitNightsMap, NIGHTS_ANCHORS, NIGHTS_NATIONAL_CROP } from './nightsMap';
import { expandNightsPlaces } from './nightsPlaces';

const { grid } = manifest;
const mask = new Set([...expandNightsPlaces(lookup, grid).values()].flat());
const aleppo = NIGHTS_ANCHORS.find(({ id }) => id === 'aleppo')!;

describe('Atlas Nights cell history', () => {
  it('resolves all six anchors and reproduces the real Aleppo readings and rounding', () => {
    expect(NIGHTS_ANCHORS.every(({ x, y }) => nightsCellAt(grid, x, y, mask) !== undefined)).toBe(true);
    const offset = nightsCellAt(grid, aleppo.x, aleppo.y, mask)!;
    expect(offset).toBe(17_338);
    expect(offset % grid.cols).toBe(102);
    expect(Math.floor(offset / grid.cols)).toBe(62);
    const grids = decodeGrids(manifest, readFileSync('public/assets/atlas/nights/grid.bin'));
    const series = cellSeries(grids, manifest, offset);
    expect(series).toHaveLength(178);
    for (const [year, value, rounded] of [[2012, 19.058677, '19.1'], [2016, 0.865893, '0.9'], [2026, 28.247027, '28.2']] as const) {
      const index = manifest.months.findIndex(({ ym }) => ym === `${year}-10`);
      expect(series[index]).toBe(codesForMonth(grids, manifest, index)[offset]);
      expect(manifest.lut.values[series[index]]).toBeCloseTo(value, 6);
      expect(cellValue(series[index], manifest)).toBe(`نحو ${rounded}`);
    }
  });

  it('inverts the fitted CSS coordinates and rejects sea, letterbox space and frame edges', () => {
    const fit = fitNightsMap(NIGHTS_NATIONAL_CROP, 760, 200);
    const point = fit.toViewport(aleppo.x, aleppo.y);
    expect(nightsPointerCell(grid, fit, point.x, point.y, mask)).toBe(17_338);
    expect(nightsPointerCell(grid, fit, fit.viewport.x - 1, point.y, mask)).toBeUndefined();
    const coast = fit.toViewport(200, 425);
    expect(coast.x).toBeGreaterThan(fit.viewport.x);
    expect(nightsPointerCell(grid, fit, coast.x, coast.y, mask)).toBeUndefined();
    const last = cellOffset(grid, grid.cols - 1, 0, new Set([grid.cols - 1]))!;
    const box = nightsCellBox(grid, last);
    expect(nightsCellAt(grid, box.x + box.w * 0.99, box.h / 2, new Set([last]))).toBe(last);
    expect(nightsCellAt(grid, grid.frame_width, box.h / 2, new Set([last, last + 1]))).toBeUndefined();
    expect(cellOffset(grid, -1, 1, new Set([last]))).toBeUndefined();
  });

  it('keeps zero, below-floor and missing cell data distinct from gaps and record boundaries', () => {
    const entries = nightsTimeline(manifest.months.filter(({ ym }) => ym !== '2012-02'));
    const codes = entries.map((_, index) => [0, 1, manifest.lut.nodata][index % 3]);
    const { rows } = cellCalendar(entries, codes);
    expect(rows[0][0]).toMatchObject({ code: 0, outside: false });
    expect(rows[1][0]).toMatchObject({ entry: undefined, outside: false });
    expect(rows[2][0]).toMatchObject({ code: 1, outside: false });
    expect(rows[3][0]).toMatchObject({ code: manifest.lut.nodata, outside: false });
    expect(rows[11].at(-1)).toMatchObject({ entry: undefined, outside: true });
    expect(cellValue(0, manifest)).toBe('0');
    expect(cellValue(1, manifest)).toContain('أقل من');
    expect(cellValue(manifest.lut.nodata, manifest)).toBe('لا بيانات في الخلية');
  });
});
