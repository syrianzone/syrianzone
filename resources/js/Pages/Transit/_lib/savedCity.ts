import { mapDataPath } from './api'
import { cityArchive } from './archive'

/**
 * A city kept on the device: its map file, its page, its lines and the code that
 * draws them, in a cache of its own that no release of the site clears. Once
 * saved, the page, the search and the planner open with no connection.
 *
 * Everything is stored here rather than left to the service worker's running
 * cache: on a first visit the page's code loads before the worker does, and a
 * release may drop that cache while the saved page still asks for its old files.
 */

/** Shared with `SAVED_CITIES_CACHE` in public/sw.js, which must never drop it. */
const CACHE = 'syrian-zone-saved-cities'

/** Everything else the map draws with. */
const FURNITURE = [
  '/styles/styles/transit-light.json',
  '/styles/styles/transit-dark.json',
  '/styles/mapbox-gl-rtl-text.min.js',
  '/assets/population/syria_border.geojson',
  ...['Regular', 'Bold'].flatMap((weight) =>
    // Latin, Arabic, punctuation, and the joined Arabic forms the text shaper asks for.
    ['0-255', '1536-1791', '8192-8447', '64256-64511', '64512-64767', '64768-65023', '65024-65279'].map(
      (range) => `/fonts/map/IBM%20Plex%20Sans%20Arabic%20${weight}/${range}.pbf`,
    ),
  ),
]

const pagePath = (cityId: string) => `/transit/city/${cityId}`
const MAP_PREFIX = '/transit/saved-map/'
/** The device's own name for the file, so a newer archive replaces the older one. */
const mapKey = (mapGroup: readonly string[]) => `${MAP_PREFIX}${mapGroup[0]}`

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

interface Manifest {
  [source: string]: { file: string; css?: string[]; imports?: string[] } | undefined
}

const PAGE = 'resources/js/Pages/Transit/city/[id]/Index.tsx'
const MAP = 'resources/js/Pages/Transit/_components/map/TransitMap.tsx'

/** The files a page names in its head: its code, its styles, its fonts and icons. */
export function pageFiles(html: string, origin: string): string[] {
  const tags = html.match(/<(?:link|script)\b[^>]*>/g) ?? []
  const urls = tags.flatMap((tag) => {
    const address = /\s(?:href|src)="([^"]+)"/.exec(tag)?.[1]
    return address ? [new URL(address, origin)] : []
  })
  return [...new Set(urls.filter((url) => url.origin === origin && /^\/(build|fonts|assets)\//.test(url.pathname)).map((url) => url.pathname))]
}

/** The files of the map, which the page loads on its own later and does not name. */
export function mapFiles(manifest: Manifest): string[] {
  const seen = new Set<string>()
  const files = new Set<string>()
  const add = (source: string) => {
    const chunk = manifest[source]
    if (!chunk || seen.has(source)) return
    seen.add(source)
    for (const file of [chunk.file, ...(chunk.css ?? [])]) files.add(`/build/${file}`)
    chunk.imports?.forEach(add)
  }
  add(MAP)
  return [...files]
}

/** The code behind the saved page. The development server has no built files to keep. */
async function codeFiles(html: string, signal: AbortSignal): Promise<string[]> {
  const named = pageFiles(html, window.location.origin)
  if (import.meta.env.DEV) return []
  const response = await fetch('/build/manifest.json', { cache: 'no-cache', signal })
  if (!response.ok) throw new Error(`The manifest answered ${response.status}`)
  const manifest = (await response.json()) as Manifest
  // Just after a release the page may still be the one before it. Saving the two
  // together would keep a page that cannot find its map.
  if (!named.includes(`/build/${manifest[PAGE]?.file}`)) throw new Error('The page and its files are of two releases')
  return [...named, ...mapFiles(manifest)]
}

/** The city's file is what says it is saved. With none left, neither is the rest needed. */
async function dropIfEmpty(): Promise<void> {
  const keys = await (await caches.open(CACHE)).keys()
  if (!keys.some((request) => new URL(request.url).pathname.startsWith(MAP_PREFIX))) await caches.delete(CACHE)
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
  const keep = async (path: string) => {
    const response = await fetch(path, { signal })
    if (!response.ok) throw new Error(`${path} answered ${response.status}`)
    await cache.put(path, response)
  }
  try {
    // A guest's copy: the saved page must not carry the account that saved it.
    const page = await fetch(pagePath(cityId), { credentials: 'omit', signal })
    if (!page.ok) throw new Error(`The page answered ${page.status}`)
    const code = await codeFiles(await page.clone().text(), signal)
    await Promise.all([mapDataPath(cityId), ...FURNITURE, ...new Set(code)].map(keep))
    await cache.put(pagePath(cityId), page)
    // Last, because the map file is what says the city is saved.
    await cache.put(mapKey(mapGroup), new Response(map))
  } catch (error) {
    await dropIfEmpty()
    throw error
  }
  // Asks the browser not to evict it under storage pressure; it may decline.
  await navigator.storage?.persist?.().catch(() => false)
  return map
}

export async function forgetCity(mapGroup: readonly string[]): Promise<void> {
  const cache = await caches.open(CACHE)
  await Promise.all([cache.delete(mapKey(mapGroup)), ...mapGroup.flatMap((id) => [cache.delete(pagePath(id)), cache.delete(mapDataPath(id))])])
  await dropIfEmpty()
}
