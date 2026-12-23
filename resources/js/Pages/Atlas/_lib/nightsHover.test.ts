import { describe, expect, it } from 'vitest';
import { GOVERNORATES } from '@/Domain/geography/governorates';
import { cellPlaceLabel, hoverReading, invertPlaces } from './nightsHover';
import type { NightsManifest } from './nights';

const manifest = {
  grid: { cols: 10, rows: 5, west: 33, east: 43, south: 31, north: 37, frame_width: 1000, frame_height: 500 },
  lut: {
    nodata: 255,
    values: Array.from({ length: 256 }, (_, code) => (code === 0 || code === 255 ? 0 : code / 10)),
  },
  display: { min: 0.05, max: 150 },
  source: { units: 'nW/cm²/sr', units_ar: 'نانوواط' },
} as unknown as NightsManifest;

describe('night-lights hover helpers', () => {
  it('inverts governorate offsets to a cell lookup', () => {
    const byCell = invertPlaces(new Map([['aleppo', [1, 2]], ['homs', [3]]]));
    expect(byCell.get(1)).toBe('aleppo');
    expect(byCell.get(2)).toBe('aleppo');
    expect(byCell.get(3)).toBe('homs');
    expect(byCell.get(4)).toBeUndefined();
  });

  it('names a governorate cell or falls back to coordinates', () => {
    const byCell = new Map([[11, GOVERNORATES[0].id]]);
    const known = cellPlaceLabel(manifest, byCell, 11);
    expect(known.place).toBe(GOVERNORATES[0].nameAr);
    expect(known.label).toBe(GOVERNORATES[0].nameAr);
    const unknown = cellPlaceLabel(manifest, byCell, 0);
    expect(unknown.place).toBeUndefined();
    expect(unknown.label).toContain('°');
  });

  it('reports value, copy and percent change against a comparison month', () => {
    const byCell = new Map<number, string>();
    const codes = new Uint8Array(50).fill(0);
    codes[7] = 20; // value 2.0
    const base = new Uint8Array(50).fill(0);
    base[7] = 10; // value 1.0
    const reading = hoverReading(manifest, byCell, codes, 7, { codes: base, month: 'تشرين الأول 2012' });
    expect(reading.value).toBe(2);
    expect(reading.delta?.percent).toBeCloseTo(100);
    expect(reading.text).toContain('نحو');
  });

  it('handles missing cells without inventing a change', () => {
    const codes = new Uint8Array(50).fill(255);
    const base = new Uint8Array(50).fill(10);
    const reading = hoverReading(manifest, new Map(), codes, 3, { codes: base, month: '2012' });
    expect(reading.value).toBeNull();
    expect(reading.delta).toBeUndefined();
    expect(reading.text).toBe('لا بيانات هنا');
  });
});
