import { useCallback, useEffect, useRef } from 'react'
import type { FeatureCollection } from 'geojson'
import type maplibregl from 'maplibre-gl'
import { useMapColors } from '@/Components/map/mapColors'
import { useMap } from '@/Components/map/MapContext'
import { useMapLayer } from '@/Components/map/useMapLayer'
import { TRANSIT_MAP_COLORS } from '../../_lib/mapColors'
import type { LngLat } from '../../_lib/metric'
import { detach } from './images'

const SOURCE = 'transit-location'
const LAYERS = ['transit-location-halo', 'transit-location-dot']

const collection = (point: LngLat | null): FeatureCollection => ({
  type: 'FeatureCollection',
  features: point ? [{ type: 'Feature', geometry: { type: 'Point', coordinates: point }, properties: {} }] : [],
})

export default function LocationLayer({ point }: { point: LngLat | null }) {
  const map = useMap()
  const colors = useMapColors(TRANSIT_MAP_COLORS)
  const pointRef = useRef(point)
  pointRef.current = point

  const attach = useCallback(
    (target: maplibregl.Map) => {
      target.addSource(SOURCE, { type: 'geojson', data: collection(pointRef.current) })
      target.addLayer({ id: 'transit-location-halo', type: 'circle', source: SOURCE, paint: { 'circle-radius': 18, 'circle-color': colors.userLocationHalo } })
      target.addLayer({
        id: 'transit-location-dot',
        type: 'circle',
        source: SOURCE,
        paint: { 'circle-radius': 7, 'circle-color': colors.userLocation, 'circle-stroke-width': 2.5, 'circle-stroke-color': colors.markerStroke },
      })
      return () => detach(target, LAYERS, [SOURCE])
    },
    [colors],
  )
  useMapLayer(attach)

  useEffect(() => {
    map.getSource<maplibregl.GeoJSONSource>(SOURCE)?.setData(collection(point))
  }, [map, point])

  return null
}
