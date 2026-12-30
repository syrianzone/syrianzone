import { useMemo, useState, type ReactNode } from 'react'
import type maplibregl from 'maplibre-gl'
import type { Bounds } from '@/Components/map/geo'
import { MapCanvas } from '@/Components/map/MapCanvas'
import { BASEMAP_STYLES } from '@/Components/map/resolveStyle'
import { transitBasemap } from '../../_lib/basemap'

interface CityCanvasProps {
  bounds: Bounds
  /** The city's own map file, when the visitor saved it. */
  saved?: Blob | null
  /** How far out the map may go. A map of the whole country needs more room. */
  minZoom?: number
  children: ReactNode
}

/** The map every transit page draws on: our basemap, held to one city. */
export default function CityCanvas({ bounds, saved = null, minZoom = 8, children }: CityCanvasProps) {
  // Our archive could not be reached: draw the shared basemap instead of none.
  const [fallback, setFallback] = useState(false)
  // Read once: a city saved while its map is open is used from the next visit.
  const [initial] = useState(saved)
  const styles = useMemo(() => (fallback ? BASEMAP_STYLES : transitBasemap(initial)), [fallback, initial])

  const [[west, south], [east, north]] = bounds
  const maxBounds = useMemo<maplibregl.LngLatBoundsLike>(() => {
    const lng = (east - west) * 0.6
    const lat = (north - south) * 0.6
    return [[west - lng, south - lat], [east + lng, north + lat]]
  }, [west, south, east, north])

  return (
    <MapCanvas
      key={fallback ? 'shared' : 'own'}
      bounds={bounds}
      maxBounds={maxBounds}
      minZoom={minZoom}
      maxZoom={18}
      controls="bottom-right"
      styles={styles}
      onInitialLoadError={() => {
        if (!initial && navigator.onLine) setFallback(true)
      }}
      className="absolute inset-0"
    >
      {children}
    </MapCanvas>
  )
}
