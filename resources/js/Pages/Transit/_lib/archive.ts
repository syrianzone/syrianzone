import { mediaUrl } from '@/Lib/media'
import raw from '../../../../data/transit.json'

/**
 * Where our own basemap files are, as `php artisan transit:basemap` lays them
 * out: `<folder>/syria.pmtiles` and `<folder>/cities/<map>.pmtiles`.
 */

const key = raw.basemap_archive as string | null

/** The country's archive, or null while the site still draws the shared basemap. */
export const ARCHIVE: string | null =
  (import.meta.env?.VITE_TRANSIT_BASEMAP as string | undefined) || (key ? mediaUrl(key) : null)

/** One map's own file, small enough to keep on a device. Cities of one map share it. */
export function cityArchive(mapGroup: readonly string[]): string | null {
  return ARCHIVE && mapGroup[0] ? ARCHIVE.replace(/[^/]*$/, `cities/${mapGroup[0]}.pmtiles`) : null
}
