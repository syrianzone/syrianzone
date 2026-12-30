import { useCallback, useEffect, useMemo, useRef } from 'react'
import type { FeatureCollection, Point } from 'geojson'
import type maplibregl from 'maplibre-gl'
import type { ExpressionSpecification, FilterSpecification } from 'maplibre-gl'
import { useMapColors } from '@/Components/map/mapColors'
import { useMap } from '@/Components/map/MapContext'
import { useMapLayer } from '@/Components/map/useMapLayer'
import { TRANSIT_MAP_COLORS } from '../../_lib/mapColors'
import type { StopPlace } from '../../_types'
import { detach } from './images'

const SOURCE = 'transit-places'
export const PLACES_LAYER = 'transit-places-dot'
const LAYERS = [PLACES_LAYER, 'transit-places-name']

interface PlacesLayerProps {
  places: StopPlace[]
  /** Only the places these lines serve. Null shows every place. */
  focus: readonly string[] | null
  selectedId: string | null
}

export default function PlacesLayer({ places, focus, selectedId }: PlacesLayerProps) {
  const map = useMap()
  const colors = useMapColors(TRANSIT_MAP_COLORS)
  const data = useMemo<FeatureCollection<Point>>(
    () => ({
      type: 'FeatureCollection',
      features: places.map((place) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: place.coordinates },
        properties: { id: place.id, nameAr: place.nameAr, routeIds: place.routeIds, lines: place.routeIds.length },
      })),
    }),
    [places],
  )
  const stateRef = useRef({ focus, selectedId, colors })
  stateRef.current = { focus, selectedId, colors }

  const apply = useCallback((target: maplibregl.Map, ids: readonly string[] | null, selected: string | null) => {
    if (!target.getLayer(PLACES_LAYER)) return
    const isSelected: ExpressionSpecification = ['==', ['get', 'id'], selected ?? '']
    // Transfers first: from far out they are what the network is made of.
    const shown: FilterSpecification = ids
      ? ['any', isSelected, ...ids.map((id): ExpressionSpecification => ['in', id, ['get', 'routeIds']])]
      : ['any', isSelected, ['>=', ['zoom'], ['case', ['>', ['get', 'lines'], 1], 12, 13.5]]]
    target.setFilter(PLACES_LAYER, shown)
    target.setFilter('transit-places-name', [
      'all',
      shown as ExpressionSpecification,
      ['any', isSelected, ['>=', ['zoom'], ids ? 12.5 : 14.5]],
    ])
    target.setPaintProperty(PLACES_LAYER, 'circle-stroke-color', ['case', isSelected, stateRef.current.colors.pomegranate, stateRef.current.colors.ink])
    target.setLayoutProperty('transit-places-name', 'symbol-sort-key', ['case', isSelected, -100, ['-', 0, ['get', 'lines']]])
  }, [])

  const attach = useCallback(
    (target: maplibregl.Map) => {
      const many: ExpressionSpecification = ['>', ['get', 'lines'], 1]
      target.addSource(SOURCE, { type: 'geojson', data })
      target.addLayer({
        id: PLACES_LAYER,
        type: 'circle',
        source: SOURCE,
        paint: {
          // A transfer is a larger, heavier ring than a stop of one line.
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 11, ['case', many, 3, 2], 15, ['case', many, 6.5, 4.5], 18, ['case', many, 9, 7]],
          'circle-color': colors.ground,
          'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 11, ['case', many, 1.5, 1], 15, ['case', many, 3, 1.75]],
        },
      })
      target.addLayer({
        id: 'transit-places-name',
        type: 'symbol',
        source: SOURCE,
        layout: {
          'text-field': ['get', 'nameAr'],
          'text-font': ['IBM Plex Sans Arabic Bold'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 13, 11, 17, 13.5],
          'text-variable-anchor': ['top', 'bottom', 'left', 'right'],
          'text-radial-offset': 0.9,
          'text-max-width': 9,
        },
        paint: { 'text-color': colors.ink, 'text-halo-color': colors.ground, 'text-halo-width': 1.6 },
      })
      apply(target, stateRef.current.focus, stateRef.current.selectedId)
      return () => detach(target, LAYERS, [SOURCE])
    },
    [data, colors, apply],
  )
  useMapLayer(attach)

  useEffect(() => apply(map, focus, selectedId), [map, focus, selectedId, apply])

  return null
}
