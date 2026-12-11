/**
 * The compare tray: up to three units side by side under the map, kept in the
 * address (`?c=gov:aleppo,dist:hama/masyaf`) so a comparison can be shared.
 */

export const COMPARE_LIMIT = 3;

/** The rows of the tray, in order: the stored figures a reader compares units by. */
export const COMPARE_MEASURES = [
  'population_total',
  'population_modelled',
  'density',
  'idps',
  'idp_returnees',
  'abroad_arrivals',
  'idp_share',
  'returns_per_1000',
  'rainfall_season_mm',
  'rainfall_pct_normal',
  'temperature_12m_c',
  'admin_units',
  'subdistricts',
  'area_km2',
] as const;

/** Adds a unit (at the end) or takes it out; a full tray takes nothing more. */
export function toggleCompared(compared: readonly string[], unitId: string): string[] {
  if (compared.includes(unitId)) return compared.filter((id) => id !== unitId);
  if (compared.length >= COMPARE_LIMIT) return [...compared];
  return [...compared, unitId];
}

/** The `c` parameter read back: known units only, each once, three at most. */
export function parseCompared(param: string | null, known: (unitId: string) => boolean): string[] {
  if (!param) return [];
  const ids: string[] = [];
  for (const id of param.split(',')) {
    if (known(id) && !ids.includes(id) && ids.length < COMPARE_LIMIT) ids.push(id);
  }
  return ids;
}

/**
 * Which column holds a row's highest value, for the tray to mark; null when
 * fewer than two units have a value or the highest is shared.
 */
export function highestOf(values: readonly (number | undefined)[]): number | null {
  const present = values.map((value, index) => ({ value, index })).filter((entry): entry is { value: number; index: number } => entry.value !== undefined);
  if (present.length < 2) return null;
  const max = Math.max(...present.map((entry) => entry.value));
  const top = present.filter((entry) => entry.value === max);
  return top.length === 1 ? top[0].index : null;
}
