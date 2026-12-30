import { useEffect, useMemo, useState } from 'react'
import type maplibregl from 'maplibre-gl'
import { geometryPositions, type Bounds } from '@/Components/map/geo'
import { MapCanvas } from '@/Components/map/MapCanvas'
import { useMap } from '@/Components/map/MapContext'
import { BASEMAP_STYLES } from '@/Components/map/resolveStyle'
import { transitBasemap } from '../../_lib/basemap'
import { useCity } from '../../_lib/city'
import type { LngLat } from '../../_lib/metric'
import { useTransitStore } from '../../_store/useTransitStore'
import Camera from './Camera'
import LinesLayer, { LINES_LAYER } from './LinesLayer'
import LocationLayer from './LocationLayer'
import PlacesLayer, { PLACES_LAYER } from './PlacesLayer'
import TripLayer from './TripLayer'

const REACH = 9

/** One reader of map presses: an end being picked, then a place, then a line. */
function Presses() {
  const map = useMap()

  useEffect(() => {
    const hits = (point: maplibregl.Point, layer: string) =>
      map.getLayer(layer)
        ? map.queryRenderedFeatures([[point.x - REACH, point.y - REACH], [point.x + REACH, point.y + REACH]], { layers: [layer] })
        : []

    const onClick = (event: maplibregl.MapMouseEvent) => {
      const { picking, view, open, setEnd } = useTransitStore.getState()
      const place = hits(event.point, PLACES_LAYER)[0]

      if (picking) {
        const coordinates: LngLat = place?.geometry.type === 'Point' ? (place.geometry.coordinates as LngLat) : [event.lngLat.lng, event.lngLat.lat]
        setEnd(picking, { coordinates, label: place ? String(place.properties.nameAr) : 'نقطة على الخريطة' })
        return
      }
      if (view.kind === 'trip') return
      if (place) {
        open({ kind: 'place', id: String(place.properties.id) })
        return
      }
      // Where lines share a street, pressing again moves to the next of them.
      const ids = [...new Set(hits(event.point, LINES_LAYER).map((feature) => String(feature.properties.id)))].sort()
      if (ids.length === 0) return
      const current = view.kind === 'line' ? ids.indexOf(view.id) : -1
      open({ kind: 'line', id: ids[(current + 1) % ids.length] })
    }

    const onMove = (event: maplibregl.MapMouseEvent) => {
      const { picking, view } = useTransitStore.getState()
      const canvas = map.getCanvas()
      if (picking) canvas.style.cursor = 'crosshair'
      else if (view.kind === 'trip') canvas.style.cursor = ''
      else canvas.style.cursor = hits(event.point, PLACES_LAYER).length + hits(event.point, LINES_LAYER).length > 0 ? 'pointer' : ''
    }

    map.on('click', onClick)
    map.on('mousemove', onMove)
    return () => {
      map.off('click', onClick)
      map.off('mousemove', onMove)
    }
  }, [map])

  return null
}

interface TransitMapProps {
  bounds: Bounds
  /** The city's own map file, when the visitor saved it. */
  saved: Blob | null
}

export default function TransitMap({ bounds, saved }: TransitMapProps) {
  const { lines, places, location, trip } = useCity()
  const { view, from, to, spot } = useTransitStore()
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

  const planning = view.kind === 'trip'
  const lineId = view.kind === 'line' ? view.id : null
  const placeId = view.kind === 'place' ? view.id : null
  const place = useMemo(() => places.find((p) => p.id === placeId || (placeId !== null && p.stopIds.includes(placeId))) ?? null, [places, placeId])

  const focus = useMemo<string[] | null>(() => {
    if (planning) return trip ? [] : null
    if (lineId) return [lineId]
    return place && place.routeIds.length > 0 ? place.routeIds : null
  }, [planning, trip, lineId, place])

  const nearby = view.kind === 'nearby' ? location.point : null
  const target = useMemo(() => {
    if (planning) {
      if (trip) return { key: `trip:${trip.id}:${from?.coordinates}:${to?.coordinates}`, positions: trip.legs.flatMap((leg) => (leg.kind === 'ride' ? leg.path : [leg.from, leg.to])) }
      const end = to ?? from
      return end ? { key: `end:${end.coordinates}`, positions: [end.coordinates] } : null
    }
    if (spot) return { key: `spot:${spot.coordinates}`, positions: [spot.coordinates] }
    if (lineId) {
      const line = lines.features.find((feature) => feature.properties.id === lineId)
      return line ? { key: `line:${lineId}`, positions: geometryPositions(line.geometry) as LngLat[] } : null
    }
    if (place) return { key: `place:${place.id}`, positions: [place.coordinates] }
    // One move per opening: the watch keeps updating the dot, not the camera.
    return nearby ? { key: 'nearby', positions: [nearby] } : null
  }, [planning, trip, from, to, spot, lineId, lines, place, nearby])

  return (
    <MapCanvas
      key={fallback ? 'shared' : 'own'}
      bounds={bounds}
      maxBounds={maxBounds}
      minZoom={8}
      maxZoom={18}
      controls="bottom-right"
      styles={styles}
      onInitialLoadError={() => {
        if (!initial && navigator.onLine) setFallback(true)
      }}
      className="absolute inset-0"
    >
      <LinesLayer lines={lines} focus={focus} />
      <PlacesLayer places={places} focus={planning ? (trip ? [] : null) : lineId ? [lineId] : null} selectedId={place?.id ?? null} />
      <TripLayer trip={planning ? trip : null} from={planning ? from : null} to={planning ? to : null} spot={spot} />
      <LocationLayer point={location.point} />
      <Presses />
      <Camera bounds={bounds} target={target} />
    </MapCanvas>
  )
}
