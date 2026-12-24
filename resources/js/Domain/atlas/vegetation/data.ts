import vegetationRaw from '../../../../data/atlas-vegetation.json';
import { GOVERNORATES } from '@/Domain/geography/governorates';
import type { AtlasUnit } from '../units';

export type VegetationConditionLevel =
  | 'severe-decline'
  | 'notable-decline'
  | 'normal'
  | 'above-normal'
  | 'major-improvement';

export const VEGETATION_CONDITION_LEVELS: readonly VegetationConditionLevel[] = [
  'severe-decline',
  'notable-decline',
  'normal',
  'above-normal',
  'major-improvement',
];

export const VEGETATION_CONDITION_SCORE: Record<VegetationConditionLevel, number> = {
  'severe-decline': 0,
  'notable-decline': 1,
  normal: 2,
  'above-normal': 3,
  'major-improvement': 4,
};

export interface VegetationConditionMeta {
  labelAr: string;
  shortAr: string;
  bgClass: string;
  badgeClass: string;
}

export const VEGETATION_CONDITION_META: Record<VegetationConditionLevel, VegetationConditionMeta> = {
  'severe-decline': {
    labelAr: 'تراجع شديد مقارنة بالمعتاد',
    shortAr: 'تراجع شديد',
    bgClass: 'bg-atlas-veg-1',
    badgeClass: 'border-destructive/30 bg-destructive/15 text-destructive',
  },
  'notable-decline': {
    labelAr: 'تراجع ملحوظ مقارنة بالمعتاد',
    shortAr: 'تراجع ملحوظ',
    bgClass: 'bg-atlas-veg-2',
    badgeClass: 'border-warning/35 bg-warning/15 text-foreground',
  },
  normal: {
    labelAr: 'ضمن المعتاد',
    shortAr: 'ضمن المعتاد',
    bgClass: 'bg-atlas-veg-3',
    badgeClass: 'border-border bg-muted/60 text-muted-foreground',
  },
  'above-normal': {
    labelAr: 'أفضل من المعتاد',
    shortAr: 'أفضل من المعتاد',
    bgClass: 'bg-atlas-veg-4',
    badgeClass: 'border-success/30 bg-success/10 text-success',
  },
  'major-improvement': {
    labelAr: 'تحسن كبير مقارنة بالمعتاد',
    shortAr: 'تحسن كبير',
    bgClass: 'bg-atlas-veg-5',
    badgeClass: 'border-success/40 bg-success/15 text-success',
  },
};

/**
 * How a governorate's dekadal FAO GIEWS ASIS indicators map to its condition
 * level (docs/modules/atlas-vegetation.md §Condition levels). Decline is
 * checked first and wins: a high Agricultural Stress Index (share of cropland
 * under drought stress, %) or a low Vegetation Health Index (0–1) marks
 * decline whatever the other value is. A missing (null) indicator is skipped;
 * with neither, the governorate reads as `normal`.
 */
export const VEGETATION_LEVEL_RULES = {
  severeAsiMin: 50,
  severeVhiBelow: 0.35,
  notableAsiMin: 10,
  notableVhiBelow: 0.45,
  majorVhiMin: 0.65,
  aboveVhiMin: 0.55,
} as const;

export function vegetationConditionLevel(indicators: { vhi: number | null; asi: number | null }): VegetationConditionLevel {
  const { vhi, asi } = indicators;
  const r = VEGETATION_LEVEL_RULES;

  if ((asi !== null && asi >= r.severeAsiMin) || (vhi !== null && vhi < r.severeVhiBelow)) return 'severe-decline';
  if ((asi !== null && asi >= r.notableAsiMin) || (vhi !== null && vhi < r.notableVhiBelow)) return 'notable-decline';
  if (vhi !== null && vhi >= r.majorVhiMin) return 'major-improvement';
  if (vhi !== null && vhi >= r.aboveVhiMin) return 'above-normal';
  return 'normal';
}

export interface VegetationLandCoverClass {
  id: number;
  nameAr: string;
  color: string;
  group: string;
}

export interface VegetationSource {
  title: string;
  url: string;
}

export interface GovernorateLandCover {
  totalKm2: number;
  classes: Record<string, number>;
}

export interface GovernorateCondition {
  vhi: number | null;
  mvhi: number | null;
  asi: number | null;
  ndvi: number | null;
  level: VegetationConditionLevel;
}

export interface AnnualConditionPoint {
  year: number;
  mvhi: number | null;
  asi: number | null;
}

export interface VegetationData {
  meta: {
    lastReviewed: string;
    giewsDate: string;
  };
  landCover: {
    year: number;
    resolutionMeters: number;
    overallAccuracyPct: number;
    license: string;
    bounds: [number, number, number, number];
    gridSize: [number, number];
    imageUrl: string;
    gridUrl: string;
    classes: VegetationLandCoverClass[];
    national: GovernorateLandCover;
    governorates: Record<string, GovernorateLandCover>;
    sources: VegetationSource[];
  };
  currentCondition: {
    asOf: string;
    dekadLabelAr: string;
    disclaimerAr: string;
    governorates: Record<string, GovernorateCondition>;
    annualHistory?: {
      years: number[];
      national: AnnualConditionPoint[];
      governorates: Record<string, AnnualConditionPoint[]>;
    };
    sources: VegetationSource[];
  };
  historical: {
    periodLabel: string;
    treeCoverLoss: {
      fireKm2: number;
      otherKm2: number;
      totalKm2: number;
      caveatAr: string;
      concentrationNoteAr: string;
    };
    croplandShifts: {
      irrigatedDropPct: number;
      irrigatedShareBeforePct: number;
      irrigatedShareAfterPct: number;
      yieldDropRangeAr: string;
      summaryAr: string;
    };
    sources: VegetationSource[];
  };
}

export const VEGETATION = vegetationRaw as unknown as VegetationData;

export type VegetationUnit = Pick<AtlasUnit, 'id' | 'governorate_id' | 'name_ar'> & { level: 'governorate' };

export const UNITS: readonly VegetationUnit[] = GOVERNORATES.map((gov) => ({
  id: `gov:${gov.id}`,
  governorate_id: gov.id,
  name_ar: gov.nameAr,
  level: 'governorate',
}));

export const BY_ID = new Map(UNITS.map((unit) => [unit.id, unit]));
export const NAMES = new Map(UNITS.map((unit) => [unit.id, unit.name_ar]));

export const FOREST_CLASS_IDS = ['1', '2', '5'] as const;
export const CROPLAND_CLASS_IDS = ['7', '8'] as const;
export const VEGETATION_CLASS_IDS = [1, 2, 3, 4, 5, 6, 7, 8] as const;

export const ALL_CLASS_IDS = VEGETATION.landCover.classes.map((cls) => cls.id);

export const CLASS_PRESETS = [
  { id: 'all', label: 'الكل', ids: ALL_CLASS_IDS },
  { id: 'vegetation', label: 'الغطاء النباتي فقط', ids: [1, 2, 3, 4, 5, 6, 7, 8] },
  { id: 'forests', label: 'الغابات فقط', ids: [1, 2, 5] },
  { id: 'agriculture', label: 'الزراعة والبساتين', ids: [6, 7, 8] },
] as const;

export function forestAreaKm2(classes: Record<string, number>): number {
  return FOREST_CLASS_IDS.reduce((sum, id) => sum + (classes[id] ?? 0), 0);
}

export function croplandAreaKm2(classes: Record<string, number>): number {
  return CROPLAND_CLASS_IDS.reduce((sum, id) => sum + (classes[id] ?? 0), 0);
}

export function vegetationSharePct(entry: GovernorateLandCover | undefined): number {
  if (!entry || entry.totalKm2 <= 0) return 0;
  const vegKm2 = VEGETATION_CLASS_IDS.reduce((sum, id) => sum + (entry.classes[String(id)] ?? 0), 0);
  return (vegKm2 / entry.totalKm2) * 100;
}

export function parseClassFilter(raw: string | null): Set<number> {
  if (!raw) return new Set(ALL_CLASS_IDS);
  if (raw.trim() === 'none') return new Set();
  const valid = new Set(ALL_CLASS_IDS);
  const picked = raw
    .split(',')
    .map((part) => Number.parseInt(part.trim(), 10))
    .filter((id) => valid.has(id));
  return picked.length > 0 ? new Set(picked) : new Set(ALL_CLASS_IDS);
}

export function serializeClassFilter(active: ReadonlySet<number>): string | null {
  if (active.size === ALL_CLASS_IDS.length) return null;
  if (active.size === 0) return 'none';
  return ALL_CLASS_IDS.filter((id) => active.has(id)).join(',');
}
