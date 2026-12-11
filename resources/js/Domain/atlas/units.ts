import type { paths } from '@/types/api.generated';

/**
 * What the atlas reads, typed from the API contract (`GET /api/v1/atlas`): the
 * page's Inertia prop is the same `AtlasData::summary()` the endpoint serves.
 */
export type AtlasSummary = NonNullable<paths['/v1/atlas']['get']['responses'][200]['content']['application/json']['data']>;
export type AtlasUnit = AtlasSummary['units'][number];
export type AtlasDataset = AtlasSummary['datasets'][number];

export type AtlasLevel = 'governorate' | 'district';

export const LEVELS: readonly AtlasLevel[] = ['governorate', 'district'];

export const LEVEL_LABELS: Record<AtlasLevel, string> = {
  governorate: 'المحافظات',
  district: 'المناطق',
};

export function isLevel(value: unknown): value is AtlasLevel {
  return value === 'governorate' || value === 'district';
}

/** `gov:aleppo` for a governorate id from `resources/data/governorates.json`. */
export function governorateUnitId(governorateId: string): string {
  return `gov:${governorateId}`;
}

/**
 * The unit's id in the drawing (`resources/data/atlas-*.json`): the
 * governorate id, or `aleppo/dayr-hafir` (and `damascus`) for a district.
 */
export function drawingId(unitId: string): string {
  return unitId.replace(/^(gov|dist):/, '');
}

/** The governorate a unit belongs to, as a governorate unit id. */
export function parentUnitId(unit: AtlasUnit): string {
  return governorateUnitId(unit.governorate_id);
}

/**
 * The trail a unit's card heads with: «محافظة حلب» for a district, nothing
 * for a governorate (its name is the heading).
 */
export function unitTrail(unit: AtlasUnit, byId: ReadonlyMap<string, AtlasUnit>): string[] {
  if (unit.level !== 'district') return [];
  const parent = byId.get(parentUnitId(unit));
  return parent ? [`محافظة ${parent.name_ar}`, 'منطقة'] : ['منطقة'];
}

/**
 * The official administrative units of a unit, in one line:
 * «2 مدينة · 3 بلدة · 0 بلدية · 79 تجمعاً». Counted by the official report.
 */
export function adminCountsLine(unit: AtlasUnit): string | null {
  const counts = unit.admin.counts ?? {};
  const parts: string[] = [];
  const push = (key: string, word: string) => {
    const n = counts[key];
    if (typeof n === 'number') parts.push(`${n} ${word}`);
  };
  push('cities', 'مدينة');
  push('towns', 'بلدة');
  push('municipalities', 'بلدية');
  if (unit.level === 'district') push('localities', 'تجمعاً');
  return parts.length === 0 ? null : parts.join(' · ');
}

/**
 * A district's status against the 2020 boundaries (doc 03): a district the
 * 2025 division created or rebuilt says so in its card.
 */
export const STATUS_NOTES: Record<string, string> = {
  new: 'منطقة أُحدثت في تقسيم 2025',
  reconstituted: 'منطقة أُعيد تشكيلها في تقسيم 2025',
  grown: 'منطقة توسّعت في تقسيم 2025',
  reduced: 'منطقة اقتُطع منها جزء في تقسيم 2025',
};
