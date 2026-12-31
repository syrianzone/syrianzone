import { describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { legendOf, figureText } from '../indicators';
import { buildVegetationCsv } from './csv';
import {
  ALL_CLASS_IDS,
  UNITS,
  VEGETATION,
  forestAreaKm2,
  parseClassFilter,
  serializeClassFilter,
  vegetationConditionLevel,
} from './data';
import { MEASURES, VALUES, compareUnits, placeOf } from './measures';
import {
  NDVI_COMPARE_PRESETS,
  NDVI_FRAMES,
  NDVI_MANIFEST,
  decodeNdviCode,
  deltaNdviColorRgb,
  formatNdviMonthAr,
  ndviColorRgb,
} from './ndvi';

describe('Atlas vegetation domain', () => {
  it('derives every governorate condition level from its stored VHI and ASI indicators', () => {
    for (const [id, entry] of Object.entries(VEGETATION.currentCondition.governorates)) {
      expect(vegetationConditionLevel(entry), id).toBe(entry.level);
    }
  });

  it('gives decline precedence over improvement and handles missing indicators', () => {
    expect(vegetationConditionLevel({ vhi: 0.7, asi: 60 })).toBe('severe-decline');
    expect(vegetationConditionLevel({ vhi: 0.7, asi: 12 })).toBe('notable-decline');
    expect(vegetationConditionLevel({ vhi: null, asi: 12 })).toBe('notable-decline');
    expect(vegetationConditionLevel({ vhi: 0.6, asi: null })).toBe('above-normal');
    expect(vegetationConditionLevel({ vhi: 0.7, asi: 0 })).toBe('major-improvement');
    expect(vegetationConditionLevel({ vhi: null, asi: null })).toBe('normal');
  });

  it('covers all 14 Syrian governorates across land cover and current condition', () => {
    expect(UNITS).toHaveLength(14);
    for (const unit of UNITS) {
      expect(VEGETATION.landCover.governorates[unit.governorate_id], unit.id).toBeDefined();
      expect(VEGETATION.currentCondition.governorates[unit.governorate_id], unit.id).toBeDefined();
      expect(VALUES.forest_km2[unit.id]).toBeGreaterThanOrEqual(0);
    }
  });

  it('ranks Latakia first in forest area and formats condition labels in Arabic', () => {
    const sorted = [...UNITS].sort((a, b) => compareUnits('forest_km2', a.id, b.id));
    expect(sorted[0].governorate_id).toBe('latakia');
    expect(placeOf('forest_km2', sorted[0])).toEqual({ rank: 1, of: 14 });
    expect(forestAreaKm2(VEGETATION.landCover.national.classes)).toBeGreaterThan(5000);

    const legend = legendOf(MEASURES.condition_level, 'governorate');
    expect(legend).toHaveLength(5);
    expect(legend[0].label).toBe('تراجع شديد');
    expect(legend[4].label).toBe('تحسن كبير');
    expect(figureText(2, MEASURES.condition_level)).toBe('ضمن المعتاد');
  });

  it('round-trips class filter URL parameters cleanly', () => {
    expect(serializeClassFilter(new Set(ALL_CLASS_IDS))).toBeNull();
    expect(serializeClassFilter(new Set())).toBe('none');
    expect([...parseClassFilter('none')]).toEqual([]);
    const subset = new Set([1, 2, 5]);
    const serialized = serializeClassFilter(subset);
    expect(serialized).toBe('1,2,5');
    expect([...parseClassFilter(serialized)]).toEqual([1, 2, 5]);
    expect([...parseClassFilter('invalid')]).toEqual(ALL_CLASS_IDS);
  });

  it('exports a UTF-8 BOM CSV with all 14 governorates and FAO attribution', () => {
    const csv = buildVegetationCsv();
    expect(csv.startsWith('\uFEFF')).toBe(true);
    const lines = csv.trim().split('\r\n');
    expect(lines).toHaveLength(15);
    expect(lines[0]).toContain('governorate_id,governorate_ar,total_km2,forest_km2');
    expect(csv).toContain('اللاذقية');
    expect(csv).toContain('FAO Land Cover Syria 2024');
    expect(csv).toContain('CC BY 4.0');
  });

  it('ships a valid NASA MODIS NDVI manifest, binary asset, decoder, and curated comparison presets', () => {
    expect(NDVI_FRAMES.length).toBeGreaterThanOrEqual(20);
    expect(NDVI_COMPARE_PRESETS.length).toBeGreaterThanOrEqual(3);
    const binPath = resolve(process.cwd(), 'public', NDVI_MANIFEST.grid.url.replace(/^\//, ''));
    expect(existsSync(binPath), binPath).toBe(true);

    expect(decodeNdviCode(0)).toBeNull();
    expect(decodeNdviCode(255)).toBeNull();
    expect(decodeNdviCode(1)).toBeCloseTo(NDVI_MANIFEST.grid.ndviMin, 3);
    expect(decodeNdviCode(NDVI_MANIFEST.grid.codes)).toBeCloseTo(NDVI_MANIFEST.grid.ndviMax, 3);

    expect(formatNdviMonthAr('2026-04')).toBe('نيسان 2026');
    expect(ndviColorRgb(0.0)[0]).toBeGreaterThan(ndviColorRgb(0.75)[0]);
    expect(deltaNdviColorRgb(-0.2)[0]).toBeGreaterThan(deltaNdviColorRgb(0.2)[0]);
  });
});
