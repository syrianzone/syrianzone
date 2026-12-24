import {
  UNITS,
  VEGETATION,
  VEGETATION_CONDITION_META,
  croplandAreaKm2,
  forestAreaKm2,
  vegetationSharePct,
} from './data';

function escapeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  const text = String(value);
  if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

/**
 * UTF-8 CSV (with BOM for Excel Arabic support) containing FAO 2024 land cover
 * areas and FAO GIEWS / ASIS current condition indicators per governorate.
 */
export function buildVegetationCsv(): string {
  const headers = [
    'governorate_id',
    'governorate_ar',
    'total_km2',
    'forest_km2',
    'forest_pct',
    'orchards_km2',
    'rainfed_cropland_km2',
    'irrigated_cropland_km2',
    'cropland_total_km2',
    'vegetation_share_pct',
    'barren_km2',
    'urban_km2',
    'water_km2',
    'giews_as_of',
    'condition_level',
    'condition_ar',
    'vhi',
    'mvhi',
    'asi_pct',
    'ndvi',
    'landcover_source',
    'landcover_license',
  ];

  const rows: (string | number | null)[][] = [headers];

  for (const unit of UNITS) {
    const id = unit.governorate_id;
    const lc = VEGETATION.landCover.governorates[id];
    const cond = VEGETATION.currentCondition.governorates[id];
    const forest = lc ? Number(forestAreaKm2(lc.classes).toFixed(1)) : null;
    const forestPct = lc && lc.totalKm2 > 0 && forest !== null ? Number(((forest / lc.totalKm2) * 100).toFixed(1)) : null;
    const cropland = lc ? Number(croplandAreaKm2(lc.classes).toFixed(1)) : null;
    const vegShare = lc ? Number(vegetationSharePct(lc).toFixed(1)) : null;

    rows.push([
      id,
      unit.name_ar,
      lc?.totalKm2 ?? null,
      forest,
      forestPct,
      lc?.classes['6'] ?? null,
      lc?.classes['7'] ?? null,
      lc?.classes['8'] ?? null,
      cropland,
      vegShare,
      lc?.classes['9'] ?? null,
      lc?.classes['10'] ?? null,
      lc?.classes['11'] ?? null,
      VEGETATION.currentCondition.asOf,
      cond?.level ?? null,
      cond ? VEGETATION_CONDITION_META[cond.level].shortAr : null,
      cond?.vhi ?? null,
      cond?.mvhi ?? null,
      cond?.asi ?? null,
      cond?.ndvi ?? null,
      `FAO Land Cover Syria ${VEGETATION.landCover.year}`,
      VEGETATION.landCover.license,
    ]);
  }

  return `\uFEFF${rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n')}\r\n`;
}
