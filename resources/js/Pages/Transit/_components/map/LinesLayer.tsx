import { useCallback, useEffect, useMemo, useRef } from 'react'
import type maplibregl from 'maplibre-gl'
import type { ExpressionSpecification } from 'maplibre-gl'
import { firstSymbolLayerId } from '@/Components/map/layers'
import { useMapColors } from '@/Components/map/mapColors'
import { useMap } from '@/Components/map/MapContext'
import { useMapLayer } from '@/Components/map/useMapLayer'
import { layLanes } from '../../_lib/corridors'
import { buildColorMatch, TRANSIT_MAP_COLORS } from '../../_lib/mapColors'
import type { FeatureCollection, RouteProperties } from '../../_types'
import { ARROW, detach, ensureArrow } from './images'

const SOURCE = 'transit-lines'
export const LINES_LAYER = 'transit-lines-fill'
const LAYERS = ['transit-lines-case', LINES_LAYER, 'transit-lines-arrow', 'transit-lines-name']
/** A longer name does not fit along a street; the panel spells it out. */
const NAME_LIMIT = 34

const byZoom = (stops: Array<[number, number | ExpressionSpecification]>): ExpressionSpecification =>
  ['interpolate', ['linear'], ['zoom'], ...stops.flat()] as unknown as ExpressionSpecification

const WIDTH: Array<[number, number]> = [[9, 1.6], [12, 3], [15, 5], [18, 8]]
const width = (extra: number) => byZoom(WIDTH.map(([zoom, w]) => [zoom, w + extra]))
/** One lane is a line's own width and a hair of ground between two. A line in focus is alone, so it takes the centre and runs unbroken. */
const offset = (isFocused: ExpressionSpecification | null) =>
  byZoom(
    WIDTH.map(([zoom, w]) => {
      const lane: ExpressionSpecification = ['*', ['get', 'lane'], w + 1]
      return [zoom, isFocused ? ['case', isFocused, 0, lane] : lane]
    }),
  )

interface LinesLayerProps {
  lines: FeatureCollection<RouteProperties>
  /** The lines to bring forward; the rest step back. Null shows all alike, empty dims all. */
  focus: readonly string[] | null
}

export default function LinesLayer({ lines, focus }: LinesLayerProps) {
  const map = useMap()
  const colors = useMapColors(TRANSIT_MAP_COLORS)
  const data = useMemo(() => layLanes(lines.features), [lines])
  const focusRef = useRef(focus)
  focusRef.current = focus

  const applyFocus = useCallback((target: maplibregl.Map, ids: readonly string[] | null) => {
    if (!target.getLayer(LINES_LAYER)) return
    const isFocused: ExpressionSpecification = ['in', ['get', 'id'], ['literal', [...(ids ?? [])]]]
    const opacity = (on: number, off: number) => (ids ? (['case', isFocused, on, off] as ExpressionSpecification) : on)
    for (const id of ['transit-lines-case', LINES_LAYER]) {
      target.setPaintProperty(id, 'line-offset', offset(ids ? isFocused : null))
      target.setLayoutProperty(id, 'line-sort-key', ids ? ['case', isFocused, 1, 0] : 0)
    }
    target.setPaintProperty('transit-lines-case', 'line-opacity', opacity(1, 0))
    target.setPaintProperty(LINES_LAYER, 'line-opacity', opacity(1, 0.16))
    // Arrows answer "which way", a question about one line at a time.
    target.setFilter('transit-lines-arrow', isFocused)
    target.setFilter(
      'transit-lines-name',
      ids ? ['all', isFocused, ['<=', ['length', ['get', 'nameAr']], NAME_LIMIT]] : ['<=', ['length', ['get', 'nameAr']], NAME_LIMIT],
    )
  }, [])

  const attach = useCallback(
    (target: maplibregl.Map) => {
      ensureArrow(target)
      const below = firstSymbolLayerId(target)
      const layout = { 'line-cap': 'round', 'line-join': 'round' } as const
      target.addSource(SOURCE, { type: 'geojson', data })
      target.addLayer(
        { id: 'transit-lines-case', type: 'line', source: SOURCE, layout, paint: { 'line-color': colors.ground, 'line-width': width(2) } },
        below,
      )
      target.addLayer(
        { id: LINES_LAYER, type: 'line', source: SOURCE, layout, paint: { 'line-color': buildColorMatch(), 'line-width': width(0) } },
        below,
      )
      target.addLayer(
        {
          id: 'transit-lines-arrow',
          type: 'symbol',
          source: SOURCE,
          minzoom: 12.5,
          layout: {
            'symbol-placement': 'line',
            'symbol-spacing': 90,
            'icon-image': ARROW,
            'icon-size': byZoom([[12, 0.45], [15, 0.7], [18, 1]]),
            'icon-allow-overlap': true,
            'icon-ignore-placement': true,
          },
        },
        below,
      )
      target.addLayer({
        id: 'transit-lines-name',
        type: 'symbol',
        source: SOURCE,
        minzoom: 13,
        layout: {
          'symbol-placement': 'line',
          'symbol-spacing': 420,
          'text-field': ['get', 'nameAr'],
          'text-font': ['IBM Plex Sans Arabic Bold'],
          'text-size': byZoom([[13, 10.5], [17, 13]]),
          'text-max-angle': 35,
          'text-padding': 6,
        },
        paint: { 'text-color': colors.ink, 'text-halo-color': colors.ground, 'text-halo-width': 1.6 },
      })
      applyFocus(target, focusRef.current)
      return () => detach(target, LAYERS, [SOURCE])
    },
    [data, colors, applyFocus],
  )
  useMapLayer(attach)

  useEffect(() => applyFocus(map, focus), [map, focus, applyFocus])

  return null
}
