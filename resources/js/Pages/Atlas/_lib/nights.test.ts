import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { zlibSync } from 'fflate';
import manifestJson from '../../../../data/atlas-nights.json';
import lookup from '../../../../data/atlas-nights-places.json';
import { expandNightsPlaces } from './nightsPlaces';
import {
  buildCodeTable,
  buildRamp,
  codesForMonth,
  decodeGrids,
  intensityForCode,
  monthName,
  logPosition,
  nearestMonth,
  nightsTimeline,
  radianceTrend,
  timelineKeyIndex,
  paintCodes,
  type NightsManifest,
} from './nights';

function fixture(): NightsManifest {
  const months = ['2012-01', '2012-02'].map((ym, index) => ({
    ym,
    year: Number(ym.slice(0, 4)),
    month: Number(ym.slice(5, 7)),
    mean_radiance: index + 0.5,
    lit_share: 0.25 * (index + 1),
    max_radiance: 100 + index,
    valid_share: 1,
    inside_cells: 4,
  }));
  return {
    version: 1,
    title_ar: 'سوريا في الليل',
    standfirst_ar: 'اختبار',
    generated_at: '2026-12-17T00:00:00+00:00',
    source: {
      name_ar: 'NASA Black Marble — VNP46A3',
      name_en: 'NASA Black Marble VNP46A3',
      variable: 'AllAngle_Composite_Snow_Free',
      quality_variable: 'AllAngle_Composite_Snow_Free_Quality',
      units: 'nW/cm²/sr',
      units_ar: 'نانوواط/سم²/ستراديان',
      resolution: '15 ثانية قوسية (~500 م)',
      agency_ar: 'NASA',
      doi: '10.5067/VIIRS/VNP46A3.002',
      url: 'https://doi.org/10.5067/VIIRS/VNP46A3.002',
      licence_ar: 'بيانات NASA المفتوحة',
    },
    method_ar: 'اختبار',
    grid: {
      cols: 2,
      rows: 2,
      west: 33,
      east: 44,
      south: 31,
      north: 38,
      cell_lon: 5.5,
      cell_lat: 3.5,
      frame_width: 1000,
      frame_height: 831,
      bytes_per_month: 4,
      packed_asset: '/assets/atlas/nights/grid.bin?v=test',
      packed_bytes: 10,
      packed_sha256: 'test',
      encoding: 'zlib',
    },
    lut: {
      values: Array.from({ length: 256 }, (_, code) => (code === 0 || code === 255 ? 0 : 0.002 * Math.pow(1.1, code))),
      nodata: 255,
      min: 0.002,
      max: 3000,
    },
    display: { min: 0.05, max: 150 },
    months,
    skipped_months: [],
    tiles: ['h21v05', 'h22v05'],
    count: months.length,
  };
}

const manifest = fixture();

describe('the night-lights grid', () => {
  it('decompresses the packed asset and slices one month per offset', () => {
    const raw = new Uint8Array([0, 1, 2, 255, 4, 5, 6, 7]);
    const grids = decodeGrids(manifest, zlibSync(raw));
    expect(Array.from(grids)).toEqual(Array.from(raw));
    expect(Array.from(codesForMonth(grids, manifest, 0))).toEqual([0, 1, 2, 255]);
    expect(Array.from(codesForMonth(grids, manifest, 1))).toEqual([4, 5, 6, 7]);
    // Out-of-range indices clamp to the first or last month.
    expect(Array.from(codesForMonth(grids, manifest, -4))).toEqual([0, 1, 2, 255]);
    expect(Array.from(codesForMonth(grids, manifest, 99))).toEqual([4, 5, 6, 7]);
  });

  it('rejects a packed grid whose length does not match the manifest', () => {
    expect(() => decodeGrids(manifest, zlibSync(new Uint8Array(3)))).toThrow(/Expected 8 bytes/);
  });
});

describe('the fixed colour scale', () => {
  it('maps log radiance between the fixed display limits and keeps no-data transparent', () => {
    const lut = manifest.lut.values;
    expect(intensityForCode(255, lut, 0.05, 150)).toBeNull();
    expect(intensityForCode(0, lut, 0.05, 150)).toBe(0);

    // Pick codes whose LUT value lies at the floor, the middle and above the ceiling.
    const atFloor = lut.findIndex((value) => value > 0 && value >= 0.05);
    const atCeiling = lut.findIndex((value) => value >= 150);
    expect(intensityForCode(atFloor, lut, 0.05, 150)).toBeLessThanOrEqual(0.12);
    expect(intensityForCode(atCeiling, lut, 0.05, 150)).toBe(1);

    const low = intensityForCode(atFloor, lut, 0.05, 150) ?? 0;
    const high = intensityForCode(atCeiling - 1, lut, 0.05, 150) ?? 0;
    expect(high).toBeGreaterThan(low);
  });

  it('builds a 256-entry RGBA ramp from ordered stops', () => {
    const ramp = buildRamp([
      [0, 0, 0],
      [255, 128, 64],
      [255, 255, 255],
    ]);
    expect(ramp).toHaveLength(1024);
    expect(Array.from(ramp.slice(0, 4))).toEqual([0, 0, 0, 255]);
    // Index 128 sits a hair past the middle stop (two segments over 255 steps).
    const middle = Math.round(0.5 * 255) * 4;
    expect(Array.from(ramp.slice(middle, middle + 4))).toEqual([255, 128, 65, 255]);
    expect(Array.from(ramp.slice(1020, 1024))).toEqual([255, 255, 255, 255]);
    expect(() => buildRamp([[0, 0, 0]])).toThrow(/two stops/);
  });

  it('turns raw codes into an RGBA lookup table and paints a month', () => {
    const ramp = buildRamp([
      [10, 20, 30],
      [200, 150, 100],
    ]);
    const table = buildCodeTable(ramp, manifest);
    expect(table[255 * 4 + 3]).toBe(0);
    expect(table[0]).toBe(10);
    expect(table[0 * 4 + 3]).toBe(255);
    expect(table[1 * 4]).toBe(10);
    expect(table[254 * 4]).toBe(200);
    expect(table[254 * 4 + 2]).toBe(100);

    const data = new Uint8ClampedArray(4 * 4);
    paintCodes(new Uint8Array([0, 254, 255, 0]), table, data);
    expect(Array.from(data.slice(0, 4))).toEqual([10, 20, 30, 255]);
    expect(Array.from(data.slice(4, 8))).toEqual([200, 150, 100, 255]);
    expect(Array.from(data.slice(8, 12))).toEqual([0, 0, 0, 0]);
  });

  it('names months in Levantine Arabic with Western digits', () => {
    expect(monthName({ year: 2026, month: 10 })).toBe('تشرين الأول 2026');
    expect(monthName({ year: 2012, month: 1 })).toBe('كانون الثاني 2012');
  });
});

describe('the generated dataset manifest', () => {
  const manifest = manifestJson as NightsManifest;

  it('describes the whole 2012-01 .. 2026-10 monthly series', () => {
    expect(manifest.version).toBe(2);
    expect(manifest.count).toBe(manifest.months.length);
    expect(manifest.months.length).toBeGreaterThanOrEqual(150);
    expect(manifest.months[0].ym).toBe('2012-01');
    expect(manifest.months.at(-1)?.ym).toBe('2026-10');
    expect(manifest.months.some((month) => month.ym === '2026-11')).toBe(false);
    expect(new Set(manifest.months.map((month) => month.ym)).size).toBe(manifest.months.length);
    for (const month of manifest.months) {
      expect(month.ym).toMatch(/^\d{4}-\d{2}$/);
      expect(month.valid_share).toBeGreaterThanOrEqual(0.9);
      expect(month.inside_cells).toBeGreaterThan(0);
      expect(month.mean_radiance).toBeGreaterThan(0);
      expect(month.lit_share).toBeGreaterThanOrEqual(0);
      expect(month.lit_share).toBeLessThanOrEqual(1);
    }
  });

  it('matches the atlas frame and carries a complete LUT', () => {
    expect(manifest.grid.cols).toBe(278);
    expect(manifest.grid.rows).toBe(189);
    expect(manifest.grid.bytes_per_month).toBe(278 * 189);
    expect(manifest.lut.values).toHaveLength(256);
    expect(manifest.lut.nodata).toBe(255);
    expect(manifest.display).toEqual({ min: 0.05, max: 150 });
    expect(manifest.grid.packed_asset).toMatch(/^\/assets\/atlas\/nights\/grid-vnp46a3-[0-9a-f]{64}\.bin$/);
    expect(manifest.source.doi).toBe('10.5067/VIIRS/VNP46A3.002');
  });
});

describe('the national timeline', () => {
  const january = { ...manifest.months[0], ym: '2012-01', year: 2012, month: 1, mean_radiance: 0.62 };
  const march = { ...january, ym: '2012-03', month: 3 };
  const october = { ...january, ym: '2026-10', year: 2026, month: 10 };
  const entries = nightsTimeline([october, january, march]);

  it('uses calendar offsets and retains the original grid index', () => {
    expect(entries.map((entry) => [entry.offset, entry.gridIndex])).toEqual([[0, 1], [2, 2], [177, 0]]);
    expect(nearestMonth(entries, 1)?.month).toBe(january);
    expect(nearestMonth(entries, 3)?.month).toBe(march);
    expect(nearestMonth(entries, 1, 2026)?.month).toBe(october);
    expect(nearestMonth(entries, 1, 2020)).toBeUndefined();
  });

  it('moves to available months with RTL arrows, Home and End', () => {
    expect(entries[timelineKeyIndex('ArrowLeft', 0, 2)!].month).toBe(march);
    expect(entries[timelineKeyIndex('ArrowRight', 1, 2)!].month).toBe(january);
    expect(timelineKeyIndex('Home', 1, 2)).toBe(0);
    expect(timelineKeyIndex('End', 1, 2)).toBe(2);
  });

  it('draws equal means at equal heights and breaks across missing months', () => {
    const { points, ceiling } = radianceTrend(entries);
    expect(ceiling).toBe(0.7);
    expect(points.map((point) => point?.beginsSegment)).toEqual([true, true, true]);
    expect(new Set(points.map((point) => point?.y)).size).toBe(1);
    expect(points.map((point) => point?.x)).toEqual([1, 1 - 2 / 177, 0]);
    expect(radianceTrend([]).points).toEqual([]);
    expect(radianceTrend(nightsTimeline([january])).points[0]?.x).toBe(1);
    expect(nearestMonth([], 0)).toBeUndefined();
    expect(logPosition(0.5, 0.05, 150)).toBeCloseTo(Math.log(10) / Math.log(3000));
  });
});

it('matches the shipped asset length, digest, dates and valid-cell counts', () => {
  const manifest = manifestJson as NightsManifest;
  const packed = readFileSync('public' + manifest.grid.packed_asset);
  expect(packed.length).toBe(manifest.grid.packed_bytes);
  expect(createHash('sha256').update(packed).digest('hex')).toBe('5cd6395f3fbbb096140b0eb903a01b0690c5b8fbcaa9b85c8ec256dd42149e53');
  expect(manifest.grid.sha256?.slice(0, 12)).toBe(manifest.grid.packed_sha256);
  const grids = decodeGrids(manifest, packed);
  expect(grids.length).toBe(manifest.grid.cols * manifest.grid.rows * manifest.count);
  expect(manifest.months.map(({ ym }) => ym)).toEqual(manifest.months.map(({ ym }) => ym).sort());
  expect(manifest.lut.values[1]).toBeGreaterThan(0);
  expect(manifest.lut.values.slice(2, 255).every((value, i) => value > manifest.lut.values[i + 1])).toBe(true);
  const footprint = [...expandNightsPlaces(lookup, manifest.grid).values()].flat();
  for (const [index, month] of manifest.months.entries()) {
    expect(month.inside_cells).toBe(footprint.length);
    const valid = codesForMonth(grids, manifest, index).reduce((count, code) => count + Number(code !== manifest.lut.nodata), 0);
    expect(valid / month.inside_cells).toBeCloseTo(month.valid_share, 4);
  }
});
