import { describe, expect, it } from 'vitest';
// @ts-expect-error plain ES module, shared with the atlas fetch scripts
import { cellsOf, dekadOf, dekadsBefore, finalUrl, meanOver, parseByteranges, prelimUrl } from './lib/chirps.mjs';
// @ts-expect-error plain ES module, shared with the atlas fetch scripts
import { compareWithWfp, parentsOf, wfpUnits } from './fetch-chirps.mjs';

/**
 * The CHIRPS reader behind fetch-chirps.mjs: dekad arithmetic, the CHC's file
 * names, the byte-range answer it parses, and the zonal mean. No network.
 */

describe('dekads', () => {
  it('counts back across months and years', () => {
    expect(dekadOf('2026-11-21')).toEqual({ year: 2026, month: 11, dekad: 3 });
    expect(dekadsBefore('2026-11-21', 8)).toBe('2026-09-01');
    expect(dekadsBefore('2026-01-01', 1)).toBe('2025-12-21');
    expect(() => dekadOf('2026-11-05')).toThrow(/does not start a dekad/);
  });

  it('names the final and the preliminary files', () => {
    expect(finalUrl('1990-10-21')).toMatch(/global_dekad_EWX\/data\/data\.1990\.103\.tiff$/);
    expect(prelimUrl('2026-11-01')).toMatch(/prelim\/global_dekad\/tifs\/chirps-v2\.0\.2026\.11\.1\.tif$/);
  });
});

describe('the byte-range answer', () => {
  it('splits a multipart/byteranges body into its parts', () => {
    const enc = new TextEncoder();
    const body = enc.encode(
      '\r\n--B1\r\nContent-Type: image/tiff\r\nContent-Range: bytes 100-103/5000\r\n\r\nABCD' +
        '\r\n--B1\r\nContent-Type: image/tiff\r\nContent-Range: bytes 200-201/5000\r\n\r\nEF\r\n--B1--\r\n',
    );
    const parts = parseByteranges('multipart/byteranges; boundary=B1', body);
    expect(parts.map((p: { start: number; total: number; bytes: Uint8Array }) => [p.start, p.total, new TextDecoder().decode(p.bytes)])).toEqual([
      [100, 5000, 'ABCD'],
      [200, 5000, 'EF'],
    ]);
    expect(() => parseByteranges('image/tiff', body)).toThrow(/Not a multipart/);
  });
});

describe('the zonal mean', () => {
  // A 4 × 2 window of 1° cells from (0, 2): row 0 is 1..4, row 1 is 5..8.
  const window = { originLon: 0, originLat: 2, step: 1, width: 4, height: 2, values: Float32Array.from([1, 2, 3, 4, 5, 6, 7, Number.NaN]) };
  const square = (id: string, x0: number, y0: number, x1: number, y1: number) => ({
    properties: { id },
    geometry: { type: 'Polygon', coordinates: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]] },
  });

  it('takes the cells whose centres fall inside, and a tiny polygon its one cell', () => {
    const cells = cellsOf([square('west', 0, 0, 2, 2), square('tiny', 3.4, 0.4, 3.6, 0.6)], window);
    expect([...cells.get('west')].sort()).toEqual([0, 1, 4, 5]);
    expect(cells.get('tiny')).toEqual([7]);
    expect(meanOver(window.values, cells.get('west'))).toBe(3.5);
    // A cell without data is skipped; none at all gives null.
    expect(meanOver(window.values, [3, 7])).toBe(4);
    expect(meanOver(window.values, [7])).toBeNull();
  });
});

describe('the check against WFP, and the parents', () => {
  const rows = [
    { date: '2026-11-11', adm_level: '2', PCODE: 'SY0100', rfh: '20', rfh_avg: '10', r3q: '90' },
    { date: '2026-11-21', adm_level: '2', PCODE: 'SY0100', rfh: '20', rfh_avg: '10', r3q: '100' },
    { date: '2026-11-21', adm_level: '2', PCODE: 'SY0200', rfh: '10', rfh_avg: '10', r3q: '100' },
    { date: '2026-11-21', adm_level: '1', PCODE: 'SY02', rfh: '99', rfh_avg: '10', r3q: '100' },
  ];

  it('flags a 1:1 district whose season or normal is off by more than 5 % and 2 mm', () => {
    const wfp = wfpUnits(rows);
    expect(wfp.get('2:SY0100')).toEqual({ season: 40, normal: 20, latest: '2026-11-21', r3q: 100 });
    expect(wfp.get('1:SY02').season).toBe(99);

    const crosswalk = { districts: [{ id: 'a', status: '1:1', ocha_pcode: 'SY0100' }, { id: 'b', status: '1:1', ocha_pcode: 'SY0200' }, { id: 'c', status: 'new', ocha_pcode: null }] };
    const ours = new Map([
      ['a', { season_mm: 41, season_normal_mm: 20 }],
      ['b', { season_mm: 11.5, season_normal_mm: 10 }],
      ['c', { season_mm: 5, season_normal_mm: 50 }],
    ]);
    // b: 15 % off but only 1.5 mm, so it passes; a passes; c is not 1:1.
    expect(compareWithWfp(ours, wfp, crosswalk).map((row: { id: string; off: boolean }) => [row.id, row.off])).toEqual([['b', false], ['a', false]]);
    ours.set('a', { season_mm: 41, season_normal_mm: 23 });
    expect(compareWithWfp(ours, wfp, crosswalk).find((row: { id: string }) => row.id === 'a').off).toBe(true);
  });

  it('takes as parent the OCHA district that gives the most area, or the governorate when WFP lacks it', () => {
    const wfp = wfpUnits(rows);
    const crosswalk = {
      districts: [
        { id: 'aleppo/new', governorate: 'aleppo', status: 'new', ocha_pcode: null },
        { id: 'aleppo/odd', governorate: 'aleppo', status: 'new', ocha_pcode: null },
      ],
      admin3: { SY020001: 'aleppo/new', SY030001: 'aleppo/new', SY090001: 'aleppo/odd' },
      splits: [],
    };
    const admin3 = [
      { pcode: 'SY020001', adm2_pcode: 'SY0200', area_km2: '300' },
      { pcode: 'SY030001', adm2_pcode: 'SY0100', area_km2: '100' },
      { pcode: 'SY090001', adm2_pcode: 'SY0900', area_km2: '50' },
    ];
    const parents = parentsOf(crosswalk, admin3, { aleppo: 'SY02' }, wfp);
    expect(parents.get('aleppo/new')).toBe('2:SY0200');
    expect(parents.get('aleppo/odd')).toBe('1:SY02');
  });
});
