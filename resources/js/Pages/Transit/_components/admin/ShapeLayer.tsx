import { useCallback } from 'react'
import type { FeatureCollection } from 'geojson'
import type maplibregl from 'maplibre-gl'
import { firstSymbolLayerId } from '@/Components/map/layers'
import { useMapColors } from '@/Components/map/mapColors'
import { useMapLayer } from '@/Components/map/useMapLayer'
import { getRouteColor, TRANSIT_MAP_COLORS } from '../../_lib/mapColors'
import { ARROW, detach, ensureArrow } from '../map/images'

const SOURCE = 'admin-shape'
const LAYERS = ['admin-shape-case', 'admin-shape-line', 'admin-shape-arrow', 'admin-shape-stop', 'admin-shape-name']

/** One line under review, as it would look once published. */
export default function ShapeLayer({ shape, colorIndex }: { shape: FeatureCollection; colorIndex: number }) {
  const colors = useMapColors(TRANSIT_MAP_COLORS)

  const attach = useCallback(
    (map: maplibregl.Map) => {
      ensureArrow(map)
      const below = firstSymbolLayerId(map)
      const layout = { 'line-cap': 'round', 'line-join': 'round' } as const
      const isStop: maplibregl.FilterSpecification = ['==', ['geometry-type'], 'Point']
      map.addSource(SOURCE, { type: 'geojson', data: shape })
      map.addLayer({ id: 'admin-shape-case', type: 'line', source: SOURCE, layout, paint: { 'line-color': colors.ground, 'line-width': 9 } }, below)
      map.addLayer({ id: 'admin-shape-line', type: 'line', source: SOURCE, layout, paint: { 'line-color': getRouteColor(colorIndex), 'line-width': 6 } }, below)
      map.addLayer(
        {
          id: 'admin-shape-arrow',
          type: 'symbol',
          source: SOURCE,
          layout: { 'symbol-placement': 'line', 'symbol-spacing': 80, 'icon-image': ARROW, 'icon-size': 0.75, 'icon-allow-overlap': true, 'icon-ignore-placement': true },
        },
        below,
      )
      map.addLayer({
        id: 'admin-shape-stop',
        type: 'circle',
        source: SOURCE,
        filter: isStop,
        paint: { 'circle-radius': 6, 'circle-color': colors.ground, 'circle-stroke-color': colors.ink, 'circle-stroke-width': 2.5 },
      })
      map.addLayer({
        id: 'admin-shape-name',
        type: 'symbol',
        source: SOURCE,
        filter: isStop,
        layout: {
          // Imported files name their stops with `name`.
          'text-field': ['coalesce', ['get', 'nameAr'], ['get', 'name'], ''],
          'text-font': ['IBM Plex Sans Arabic Bold'],
          'text-size': 12.5,
          'text-variable-anchor': ['top', 'bottom', 'left', 'right'],
          'text-radial-offset': 0.9,
          'text-max-width': 9,
        },
        paint: { 'text-color': colors.ink, 'text-halo-color': colors.ground, 'text-halo-width': 1.6 },
      })
      return () => detach(map, LAYERS, [SOURCE])
    },
    [shape, colorIndex, colors],
  )
  useMapLayer(attach)
  return null
}
