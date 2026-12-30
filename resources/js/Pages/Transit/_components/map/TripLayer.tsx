import { useCallback, useEffect, useMemo, useRef } from 'react'
import type { Feature, FeatureCollection } from 'geojson'
import type maplibregl from 'maplibre-gl'
import { firstSymbolLayerId } from '@/Components/map/layers'
import { useMapColors } from '@/Components/map/mapColors'
import { useMap } from '@/Components/map/MapContext'
import { useMapLayer } from '@/Components/map/useMapLayer'
import { getRouteColor, TRANSIT_MAP_COLORS } from '../../_lib/mapColors'
import type { Trip } from '../../_lib/planner'
import type { Endpoint } from '../../_store/useTransitStore'
import { ARROW, detach, ensureArrow } from './images'

const SOURCE = 'transit-trip'
const LAYERS = ['transit-trip-walk', 'transit-trip-case', 'transit-trip-ride', 'transit-trip-arrow', 'transit-trip-change', 'transit-trip-end', 'transit-trip-letter']

interface TripLayerProps {
  trip: Trip | null
  from: Endpoint | null
  to: Endpoint | null
  /** A searched landmark, pinned the same way. */
  spot: Endpoint | null
}

const point = (coordinates: [number, number], properties: Record<string, unknown>): Feature => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates },
  properties,
})

function draw({ trip, from, to, spot }: TripLayerProps): FeatureCollection {
  const features: Feature[] = []
  for (const leg of trip?.legs ?? []) {
    const coordinates = leg.kind === 'walk' ? [leg.from, leg.to] : leg.path
    features.push({
      type: 'Feature',
      geometry: { type: 'LineString', coordinates },
      properties: { kind: leg.kind, color: leg.kind === 'ride' ? getRouteColor(leg.route.colorIndex) : '' },
    })
    if (leg.kind === 'ride') features.push(point(leg.path[0], { kind: 'change' }), point(leg.path[leg.path.length - 1], { kind: 'change' }))
  }
  if (from) features.push(point(from.coordinates, { kind: 'end', letter: 'أ' }))
  if (to) features.push(point(to.coordinates, { kind: 'end', letter: 'ب' }))
  if (spot) features.push(point(spot.coordinates, { kind: 'end', letter: '', label: spot.label }))
  return { type: 'FeatureCollection', features }
}

export default function TripLayer(props: TripLayerProps) {
  const { trip, from, to, spot } = props
  const map = useMap()
  const colors = useMapColors(TRANSIT_MAP_COLORS)
  const data = useMemo(() => draw({ trip, from, to, spot }), [trip, from, to, spot])
  const dataRef = useRef(data)
  dataRef.current = data

  const attach = useCallback(
    (target: maplibregl.Map) => {
      ensureArrow(target)
      const below = firstSymbolLayerId(target)
      const round = { 'line-cap': 'round', 'line-join': 'round' } as const
      target.addSource(SOURCE, { type: 'geojson', data: dataRef.current })
      target.addLayer(
        {
          id: 'transit-trip-walk',
          type: 'line',
          source: SOURCE,
          filter: ['==', ['get', 'kind'], 'walk'],
          layout: round,
          paint: { 'line-color': colors.muted, 'line-width': 4, 'line-dasharray': [0, 2] },
        },
        below,
      )
      target.addLayer(
        { id: 'transit-trip-case', type: 'line', source: SOURCE, filter: ['==', ['get', 'kind'], 'ride'], layout: round, paint: { 'line-color': colors.ground, 'line-width': 11 } },
        below,
      )
      target.addLayer(
        { id: 'transit-trip-ride', type: 'line', source: SOURCE, filter: ['==', ['get', 'kind'], 'ride'], layout: round, paint: { 'line-color': ['get', 'color'], 'line-width': 7 } },
        below,
      )
      target.addLayer({
        id: 'transit-trip-arrow',
        type: 'symbol',
        source: SOURCE,
        filter: ['==', ['get', 'kind'], 'ride'],
        layout: { 'symbol-placement': 'line', 'symbol-spacing': 70, 'icon-image': ARROW, 'icon-size': 0.75, 'icon-allow-overlap': true, 'icon-ignore-placement': true },
      })
      target.addLayer({
        id: 'transit-trip-change',
        type: 'circle',
        source: SOURCE,
        filter: ['==', ['get', 'kind'], 'change'],
        paint: { 'circle-radius': 5.5, 'circle-color': colors.ground, 'circle-stroke-width': 3, 'circle-stroke-color': colors.ink },
      })
      target.addLayer({
        id: 'transit-trip-end',
        type: 'circle',
        source: SOURCE,
        filter: ['==', ['get', 'kind'], 'end'],
        paint: { 'circle-radius': 11, 'circle-color': colors.pomegranate, 'circle-stroke-width': 2.5, 'circle-stroke-color': colors.ground },
      })
      target.addLayer({
        id: 'transit-trip-letter',
        type: 'symbol',
        source: SOURCE,
        filter: ['==', ['get', 'kind'], 'end'],
        layout: {
          'text-field': ['case', ['has', 'label'], ['get', 'label'], ['get', 'letter']],
          'text-font': ['IBM Plex Sans Arabic Bold'],
          'text-size': 13,
          'text-offset': ['case', ['has', 'label'], ['literal', [0, 1.7]], ['literal', [0, 0]]],
          'text-allow-overlap': true,
          'text-ignore-placement': true,
        },
        paint: {
          'text-color': ['case', ['has', 'label'], colors.ink, colors.ground],
          'text-halo-color': ['case', ['has', 'label'], colors.ground, 'rgba(0, 0, 0, 0)'],
          'text-halo-width': 1.6,
        },
      })
      return () => detach(target, LAYERS, [SOURCE])
    },
    [colors],
  )
  useMapLayer(attach)

  useEffect(() => {
    map.getSource<maplibregl.GeoJSONSource>(SOURCE)?.setData(data)
  }, [map, data])

  return null
}
