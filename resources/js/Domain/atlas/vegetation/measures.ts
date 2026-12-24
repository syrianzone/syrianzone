import type { AtlasIndicator } from '../indicators';
import {
  UNITS,
  VEGETATION,
  VEGETATION_CONDITION_SCORE,
  croplandAreaKm2,
  forestAreaKm2,
  vegetationSharePct,
  type VegetationUnit,
} from './data';

/**
 * How the map is drawn on `/atlas/vegetation`:
 * - `landcover`: the FAO 2024 10m-derived raster layer clipped to Syria, with
 *   11 interactive class toggles and pixel inspection.
 * - `metrics`: governorate choropleth by FAO 2024 land cover figures.
 * - `condition`: governorate choropleth by FAO GIEWS / ASIS dekadal condition.
 */
export type VegetationView = 'landcover' | 'ndvi' | 'compare' | 'condition';

export const VIEWS: readonly { id: VegetationView; label: string }[] = [
  { id: 'landcover', label: 'الغطاء الأرضي (2024)' },
  { id: 'ndvi', label: 'الاخضرار عبر الزمن' },
  { id: 'compare', label: 'مقارنة قبل وبعد' },
  { id: 'condition', label: 'الحالة الراهنة' },
];

export const DEFAULT_VIEW: VegetationView = 'landcover';

export function isView(value: unknown): value is VegetationView {
  return VIEWS.some((view) => view.id === value);
}

export type LandCoverMeasure =
  | 'forest_km2'
  | 'forest_pct'
  | 'orchards_km2'
  | 'cropland_km2'
  | 'irrigated_km2'
  | 'vegetation_pct';

export type ConditionMeasure = 'condition_level' | 'vhi' | 'asi' | 'ndvi' | 'mvhi';

export type VegetationMeasure = LandCoverMeasure | ConditionMeasure;

export const LANDCOVER_MEASURES: readonly { id: LandCoverMeasure; label: string }[] = [
  { id: 'forest_km2', label: 'مساحة الغابات' },
  { id: 'forest_pct', label: 'نسبة الغابات' },
  { id: 'orchards_km2', label: 'البساتين' },
  { id: 'cropland_km2', label: 'المحاصيل الزراعية' },
  { id: 'irrigated_km2', label: 'المحاصيل المروية' },
  { id: 'vegetation_pct', label: 'نسبة الغطاء النباتي' },
];

export const CONDITION_MEASURES: readonly { id: ConditionMeasure; label: string }[] = [
  { id: 'condition_level', label: 'الحالة النباتية' },
  { id: 'vhi', label: 'الصحة النباتية (VHI)' },
  { id: 'asi', label: 'الإجهاد المائي (ASI)' },
  { id: 'ndvi', label: 'الاخضرار (NDVI)' },
  { id: 'mvhi', label: 'المتوسط الموسمي (MVHI)' },
];

export const DEFAULT_LANDCOVER_MEASURE: LandCoverMeasure = 'forest_km2';
export const DEFAULT_CONDITION_MEASURE: ConditionMeasure = 'condition_level';

export function isLandCoverMeasure(value: unknown): value is LandCoverMeasure {
  return LANDCOVER_MEASURES.some((m) => m.id === value);
}

export function isConditionMeasure(value: unknown): value is ConditionMeasure {
  return CONDITION_MEASURES.some((m) => m.id === value);
}

function makeIndicator(
  key: VegetationMeasure,
  opts: {
    source: string;
    label_ar: string;
    unit_ar: string;
    kind: string;
    scale: string;
    breaks: number[];
    decimals: number;
  },
): AtlasIndicator {
  return {
    key,
    group: 'vegetation',
    source: opts.source,
    label_ar: opts.label_ar,
    unit_ar: opts.unit_ar,
    kind: opts.kind,
    scale: opts.scale,
    breaks: { governorate: opts.breaks, district: opts.breaks },
    decimals: opts.decimals,
  };
}

export const MEASURES: Record<VegetationMeasure, AtlasIndicator> = {
  forest_km2: makeIndicator('forest_km2', {
    source: 'fao-landcover-2024',
    label_ar: 'مساحة الغابات (كثيفة ومفتوحة ومزروعة)',
    unit_ar: 'كم²',
    kind: 'area',
    scale: 'sequential',
    breaks: [50, 200, 500, 1000],
    decimals: 0,
  }),
  forest_pct: makeIndicator('forest_pct', {
    source: 'fao-landcover-2024',
    label_ar: 'نسبة الغابات من مساحة المحافظة',
    unit_ar: '%',
    kind: 'ratio',
    scale: 'sequential',
    breaks: [1, 5, 15, 35],
    decimals: 1,
  }),
  orchards_km2: makeIndicator('orchards_km2', {
    source: 'fao-landcover-2024',
    label_ar: 'البساتين والأشجار المثمرة',
    unit_ar: 'كم²',
    kind: 'area',
    scale: 'sequential',
    breaks: [100, 300, 700, 1400],
    decimals: 0,
  }),
  cropland_km2: makeIndicator('cropland_km2', {
    source: 'fao-landcover-2024',
    label_ar: 'المحاصيل الزراعية (بعلي ومروي)',
    unit_ar: 'كم²',
    kind: 'area',
    scale: 'sequential',
    breaks: [500, 1500, 4000, 8000],
    decimals: 0,
  }),
  irrigated_km2: makeIndicator('irrigated_km2', {
    source: 'fao-landcover-2024',
    label_ar: 'المحاصيل المروية',
    unit_ar: 'كم²',
    kind: 'area',
    scale: 'sequential',
    breaks: [100, 300, 600, 1200],
    decimals: 0,
  }),
  vegetation_pct: makeIndicator('vegetation_pct', {
    source: 'fao-landcover-2024',
    label_ar: 'إجمالي الغطاء النباتي والزراعي',
    unit_ar: '%',
    kind: 'ratio',
    scale: 'sequential',
    breaks: [15, 35, 55, 75],
    decimals: 1,
  }),
  condition_level: makeIndicator('condition_level', {
    source: 'fao-giews-asis',
    label_ar: 'الحالة النباتية الراهنة',
    unit_ar: '',
    kind: 'veg_condition',
    scale: 'vegetation',
    breaks: [1, 2, 3, 4],
    decimals: 0,
  }),
  vhi: makeIndicator('vhi', {
    source: 'fao-giews-asis',
    label_ar: 'مؤشر الصحة النباتية (VHI)',
    unit_ar: '',
    kind: 'index',
    scale: 'vegetation',
    breaks: [0.35, 0.45, 0.55, 0.65],
    decimals: 2,
  }),
  asi: makeIndicator('asi', {
    source: 'fao-giews-asis',
    label_ar: 'مؤشر الإجهاد المائي الزراعي (ASI)',
    unit_ar: '%',
    kind: 'ratio',
    scale: 'vegetation_reverse',
    breaks: [5, 10, 25, 50],
    decimals: 1,
  }),
  ndvi: makeIndicator('ndvi', {
    source: 'fao-giews-asis',
    label_ar: 'مؤشر الاخضرار (NDVI)',
    unit_ar: '',
    kind: 'index',
    scale: 'sequential',
    breaks: [0.12, 0.18, 0.25, 0.35],
    decimals: 3,
  }),
  mvhi: makeIndicator('mvhi', {
    source: 'fao-giews-asis',
    label_ar: 'المتوسط الموسمي للصحة النباتية (MVHI)',
    unit_ar: '',
    kind: 'index',
    scale: 'vegetation',
    breaks: [0.35, 0.45, 0.55, 0.65],
    decimals: 2,
  }),
};

export const NDVI_FRAME_INDICATOR: AtlasIndicator = {
  key: 'ndvi_frame',
  group: 'vegetation',
  source: 'nasa-modis-mod13a1',
  label_ar: 'متوسط الاخضرار (MODIS NDVI)',
  unit_ar: '',
  kind: 'index',
  scale: 'sequential',
  breaks: { governorate: [0.14, 0.22, 0.32, 0.45], district: [] },
  decimals: 2,
};

export const NDVI_DELTA_INDICATOR: AtlasIndicator = {
  key: 'ndvi_delta',
  group: 'vegetation',
  source: 'nasa-modis-mod13a1',
  label_ar: 'التغيّر في الاخضرار (NDVI)',
  unit_ar: '',
  kind: 'index',
  scale: 'vegetation',
  breaks: { governorate: [-0.10, -0.03, 0.03, 0.10], district: [] },
  decimals: 2,
};

type Values = Readonly<Record<string, number>>;

function buildValues(): Record<VegetationMeasure, Values> {
  const forest_km2: Record<string, number> = {};
  const forest_pct: Record<string, number> = {};
  const orchards_km2: Record<string, number> = {};
  const cropland_km2: Record<string, number> = {};
  const irrigated_km2: Record<string, number> = {};
  const vegetation_pct: Record<string, number> = {};
  const condition_level: Record<string, number> = {};
  const vhi: Record<string, number> = {};
  const asi: Record<string, number> = {};
  const ndvi: Record<string, number> = {};
  const mvhi: Record<string, number> = {};

  for (const unit of UNITS) {
    const govId = unit.governorate_id;
    const lc = VEGETATION.landCover.governorates[govId];
    if (lc) {
      const forest = forestAreaKm2(lc.classes);
      forest_km2[unit.id] = Number(forest.toFixed(1));
      forest_pct[unit.id] = lc.totalKm2 > 0 ? Number(((forest / lc.totalKm2) * 100).toFixed(1)) : 0;
      orchards_km2[unit.id] = Number((lc.classes['6'] ?? 0).toFixed(1));
      cropland_km2[unit.id] = Number(croplandAreaKm2(lc.classes).toFixed(1));
      irrigated_km2[unit.id] = Number((lc.classes['8'] ?? 0).toFixed(1));
      vegetation_pct[unit.id] = Number(vegetationSharePct(lc).toFixed(1));
    }

    const cond = VEGETATION.currentCondition.governorates[govId];
    if (cond) {
      condition_level[unit.id] = VEGETATION_CONDITION_SCORE[cond.level];
      if (cond.vhi !== null) vhi[unit.id] = cond.vhi;
      if (cond.asi !== null) asi[unit.id] = cond.asi;
      if (cond.ndvi !== null) ndvi[unit.id] = cond.ndvi;
      if (cond.mvhi !== null) mvhi[unit.id] = cond.mvhi;
    }
  }

  return {
    forest_km2,
    forest_pct,
    orchards_km2,
    cropland_km2,
    irrigated_km2,
    vegetation_pct,
    condition_level,
    vhi,
    asi,
    ndvi,
    mvhi,
  };
}

export const VALUES: Record<VegetationMeasure, Values> = buildValues();

/**
 * Rank units for a measure: highest first for areas/shares/VHI/NDVI, or
 * highest stress first for ASI so the most stressed governorates surface on top.
 * Missing values always come last.
 */
export function compareUnits(measure: VegetationMeasure, a: string, b: string): number {
  const values = VALUES[measure];
  const va = values[a];
  const vb = values[b];
  if (va === undefined || vb === undefined) {
    return Number(va === undefined) - Number(vb === undefined);
  }
  if (measure === 'condition_level') {
    // Most severe decline first when browsing condition, tie-breaking by lower VHI / higher ASI.
    if (va !== vb) return va - vb;
    const ga = a.replace(/^gov:/, '');
    const gb = b.replace(/^gov:/, '');
    const ca = VEGETATION.currentCondition.governorates[ga];
    const cb = VEGETATION.currentCondition.governorates[gb];
    const asiDiff = (cb?.asi ?? -1) - (ca?.asi ?? -1);
    if (asiDiff !== 0) return asiDiff;
    return (ca?.vhi ?? 1) - (cb?.vhi ?? 1);
  }
  return vb - va;
}

/** A unit's rank among governorates with a figure: «3 من 14». */
export function placeOf(measure: VegetationMeasure, unit: VegetationUnit): { rank: number; of: number } | null {
  const values = VALUES[measure];
  if (values[unit.id] === undefined) return null;
  const ranked = UNITS.filter((other) => values[other.id] !== undefined)
    .map((other) => other.id)
    .sort((a, b) => compareUnits(measure, a, b));
  return { rank: ranked.indexOf(unit.id) + 1, of: ranked.length };
}
