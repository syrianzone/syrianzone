import maplibregl from 'maplibre-gl'
import { FetchSource, PMTiles, Protocol, type RangeResponse, type Source } from 'pmtiles'
import { BASEMAP_STYLES } from '@/Components/map/resolveStyle'
import { mediaUrl } from '@/Lib/media'
import type { ColorScheme } from '@/Lib/theme'
import raw from '../../../../data/transit.json'

/**
 * Where the transit basemap comes from.
 *
 * The styles name one archive, `pmtiles://transit`. This module answers for it
 * from the city saved on the device when there is one, and from our own archive
 * on R2 otherwise. Until `basemap_archive` is set in `resources/data/transit.json`
 * the map keeps the site's shared CARTO basemap.
 */

export const TRANSIT_STYLES: Record<ColorScheme, string> = {
  light: '/styles/styles/transit-light.json',
  dark: '/styles/styles/transit-dark.json',
}

const archiveKey = raw.basemap_archive as string | null

const ARCHIVE: string | null =
  (import.meta.env?.VITE_TRANSIT_BASEMAP as string | undefined) || (archiveKey ? mediaUrl(archiveKey) : null)

/** A saved archive, read by slicing the blob. */
class BlobSource implements Source {
  constructor(private readonly blob: Blob) {}

  getKey(): string {
    return 'transit-saved'
  }

  async getBytes(offset: number, length: number): Promise<RangeResponse> {
    return { data: await this.blob.slice(offset, offset + length).arrayBuffer() }
  }
}

/** The name in the style, whichever source stands behind it. */
class NamedSource implements Source {
  constructor(private readonly source: Source) {}

  getKey(): string {
    return 'transit'
  }

  getBytes(offset: number, length: number, signal?: AbortSignal, etag?: string): Promise<RangeResponse> {
    return this.source.getBytes(offset, length, signal, etag)
  }
}

let protocol: Protocol | null = null

/**
 * The styles this visit should draw, with the archive behind them registered.
 * `saved` is the city's own archive when the visitor kept it on the device.
 */
export function transitBasemap(saved: Blob | null): Record<ColorScheme, string> {
  const source = saved ? new BlobSource(saved) : ARCHIVE ? new FetchSource(ARCHIVE) : null
  if (!source) return BASEMAP_STYLES

  if (!protocol) {
    protocol = new Protocol()
    maplibregl.addProtocol('pmtiles', protocol.tile)
  }
  protocol.add(new PMTiles(new NamedSource(source)))
  return TRANSIT_STYLES
}
