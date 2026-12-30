import { transitApi } from './api'
import { cityArchive } from './archive'

/**
 * A city kept on the device: its own map file, its page and its lines, in a
 * cache of its own that no release of the site clears. Once saved, the page,
 * the search and the planner open with no connection.
 */

/** Shared with `SAVED_CITIES_CACHE` in public/sw.js, which must never drop it. */
const CACHE = 'syrian-zone-saved-cities'

/** Everything else the map draws with. The service worker keeps what it fetches. */
const FURNITURE = [
  '/styles/styles/transit-light.json',
  '/styles/styles/transit-dark.json',
  '/styles/mapbox-gl-rtl-text.min.js',
  '/assets/population/syria_border.geojson',
  ...['Regular', 'Bold'].flatMap((weight) =>
    // Latin, Arabic, and the joined Arabic forms the text shaper asks for.
    ['0-255', '1536-1791', '64256-64511', '64512-64767', '64768-65023', '65024-65279'].map(
      (range) => `/fonts/map/IBM%20Plex%20Sans%20Arabic%20${weight}/${range}.pbf`,
    ),
  ),
]

const pagePath = (cityId: string) => `/transit/city/${cityId}`
/** The device's own name for the file, so a newer archive replaces the older one. */
const mapKey = (mapGroup: readonly string[]) => `/transit/saved-map/${mapGroup[0]}`

/** Saving needs a map file to save and a worker to serve the rest from. */
export function canSaveCity(mapGroup: readonly string[]): boolean {
  return cityArchive(mapGroup) !== null && typeof caches !== 'undefined' && 'serviceWorker' in navigator
}

export async function readSavedCity(mapGroup: readonly string[]): Promise<Blob | null> {
  if (typeof caches === 'undefined') return null
  const hit = await (await caches.open(CACHE)).match(mapKey(mapGroup))
  return hit ? hit.blob() : null
}

/** Fetch the file while reporting how much of it has arrived, from 0 to 1. */
async function download(url: string, onProgress: (share: number) => void, signal: AbortSignal): Promise<Blob> {
  const response = await fetch(url, { signal })
  if (!response.ok || !response.body) throw new Error(`The map file answered ${response.status}`)
  const total = Number(response.headers.get('Content-Length')) || 0
  const parts: BlobPart[] = []
  let received = 0
  const reader = response.body.getReader()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    parts.push(value)
    received += value.length
    if (total > 0) onProgress(Math.min(1, received / total))
  }
  // A connection that drops can end the body early without an error.
  if (total > 0 && received < total) throw new Error('The map file is incomplete')
  return new Blob(parts, { type: 'application/vnd.pmtiles' })
}

export async function saveCity(
  cityId: string,
  mapGroup: readonly string[],
  onProgress: (share: number) => void,
  signal: AbortSignal,
): Promise<Blob> {
  const url = cityArchive(mapGroup)
  if (!url) throw new Error('This city has no map file')

  const map = await download(url, onProgress, signal)
  const cache = await caches.open(CACHE)
  // A guest's copy: the saved page must not carry the account that saved it.
  const page = await fetch(pagePath(cityId), { credentials: 'omit', signal })
  if (!page.ok) throw new Error(`The page answered ${page.status}`)
  // The worker keeps what passes through it, so asking is enough to save these.
  await Promise.all([
    transitApi.mapData(cityId, signal),
    ...FURNITURE.map(async (path) => {
      const response = await fetch(path, { signal })
      if (!response.ok) throw new Error(`${path} answered ${response.status}`)
    }),
  ])
  await cache.put(pagePath(cityId), page)
  // Last, because the map file is what says the city is saved.
  await cache.put(mapKey(mapGroup), new Response(map))
  // Asks the browser not to evict it under storage pressure; it may decline.
  await navigator.storage?.persist?.().catch(() => false)
  return map
}

export async function forgetCity(cityId: string, mapGroup: readonly string[]): Promise<void> {
  const cache = await caches.open(CACHE)
  await Promise.all([cache.delete(mapKey(mapGroup)), cache.delete(pagePath(cityId))])
}
