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
  /** Hold the map to `bounds`. Off for the admin's map of the whole country. */
  held?: boolean
  children: ReactNode
}

/** The map every transit page draws on: our basemap, held to one city. */
export default function CityCanvas({ bounds, saved = null, held = true, children }: CityCanvasProps) {
  // Our archive could not be reached: draw the shared basemap instead of none.
  const [fallback, setFallback] = useState(false)
  // Read once: a city saved while its map is open is used from the next visit.
  const [initial] = useState(saved)
  const styles = useMemo(() => (fallback ? BASEMAP_STYLES : transitBasemap(initial)), [fallback, initial])

  const [[west, south], [east, north]] = bounds
  const maxBounds = useMemo<maplibregl.LngLatBoundsLike>(() => {
    const lng = (east - west) * 0.6
    const lat = (north - south) * 0.6
    // The phone's sheet covers the lower half of the map: without room to the
    // south, a city could not be brought up into the half that shows.
    return [[west - lng, south - lat * 3], [east + lng, north + lat]]
  }, [west, south, east, north])

  return (
    <MapCanvas
      key={fallback ? 'shared' : 'own'}
      bounds={bounds}
      maxBounds={held ? maxBounds : undefined}
      minZoom={held ? 8 : 3}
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
