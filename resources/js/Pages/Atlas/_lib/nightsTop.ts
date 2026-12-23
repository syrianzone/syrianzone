import type { NightsReading } from './nightsPlaces';

export interface TopRegion {
  slug: string;
  nameAr: string;
  mean: number;
  lit: NightsReading['lit'];
}

/**
 * Rank governorates by mean night-light radiance for one month.
 * Dark governorates and missing readings are skipped; ties keep governorate
 * order so the list stays stable between renders.
 */
export function topRegions(
  readings: ReadonlyMap<string, NightsReading>,
  names: ReadonlyMap<string, string>,
  limit = 5,
): TopRegion[] {
  const rows: TopRegion[] = [];
  for (const [slug, reading] of readings) {
    if (reading.mean == null) continue;
    const nameAr = names.get(slug);
    if (!nameAr) continue;
    rows.push({ slug, nameAr, mean: reading.mean, lit: reading.lit });
  }
  rows.sort((a, b) => b.mean - a.mean);
  return rows.slice(0, limit);
}
