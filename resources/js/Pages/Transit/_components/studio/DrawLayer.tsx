import { useCallback, useEffect, useRef } from 'react'
import type { Feature, FeatureCollection, LineString } from 'geojson'
import type maplibregl from 'maplibre-gl'
import {
  TerraDraw,
  TerraDrawLineStringMode,
  TerraDrawModeUndoRedo,
  TerraDrawSelectMode,
  type HexColor,
  type SnapToCustom,
} from 'terra-draw'
import { TerraDrawMapLibreGLAdapter } from 'terra-draw-maplibre-gl-adapter'
import { firstSymbolLayerId } from '@/Components/map/layers'
import { useMapColors } from '@/Components/map/mapColors'
import { useMap } from '@/Components/map/MapContext'
import { useMapLayer } from '@/Components/map/useMapLayer'
import { getRouteColor, TRANSIT_MAP_COLORS } from '../../_lib/mapColors'
import type { LngLat } from '../../_lib/metric'
import { snapTo } from '../../_lib/studio'
import { useStudioStore } from '../../_store/useStudioStore'
import { ARROW, detach, ensureArrow } from '../map/images'

const SOURCE = 'studio-line'
const LINE = 'studio-line-fill'
const LAYERS = ['studio-line-case', LINE, 'studio-line-arrow', 'studio-line-vertex']
/** How close, in pixels, a press or a snap has to be. A fingertip, not a cursor. */
const REACH = 14
/** Eleven centimetres. Terra Draw refuses coordinates with more digits than its limit. */
const round = ([lng, lat]: LngLat): LngLat => [Math.round(lng * 1e6) / 1e6, Math.round(lat * 1e6) / 1e6]

function drawing(line: LngLat[] | null, vertex: number | null): FeatureCollection {
  const features: Feature[] = []
  if (line && line.length >= 2) features.push({ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: line } })
  if (line && vertex !== null && line[vertex]) features.push({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: line[vertex] } })
  return { type: 'FeatureCollection', features }
}

interface DrawLayerProps {
  /** The published lines drawing may stick to. */
  published: LngLat[][]
}

/**
 * The line under construction. The document in the store is the truth: this
 * draws it, and Terra Draw is the hand that changes it (mouse, pen or touch).
 */
export default function DrawLayer({ published }: DrawLayerProps) {
  const map = useMap()
  const colors = useMapColors(TRANSIT_MAP_COLORS)
  const line = useStudioStore((state) => state.doc.line)
  const tool = useStudioStore((state) => state.tool)
  const vertex = useStudioStore((state) => state.vertex)
  const colorIndex = useStudioStore((state) => state.details.colorIndex)
  const drawRef = useRef<TerraDraw | null>(null)
  /** The line as Terra Draw last gave it: it already shows this one. */
  const given = useRef<LngLat[] | null>(null)
  const publishedRef = useRef(published)
  publishedRef.current = published

  const paint = useCallback((target: maplibregl.Map, coordinates: LngLat[] | null, at: number | null) => {
    ;(target.getSource(SOURCE) as maplibregl.GeoJSONSource | undefined)?.setData(drawing(coordinates, at))
  }, [])

  /** Give Terra Draw the tool and, when editing, the line to hold. */
  const hand = useCallback(() => {
    const draw = drawRef.current
    if (!draw) return
    const { tool: current, doc } = useStudioStore.getState()
    if (current === 'draw') {
      if (draw.getMode() === 'linestring') return
      draw.clear()
      draw.setMode('linestring')
      return
    }
    if (current === 'edit' && doc.line && doc.line.length >= 2) {
      if (draw.getMode() === 'select' && given.current === doc.line) return
      draw.clear()
      draw.setMode('select')
      const id = draw.getFeatureId()
      const [added] = draw.addFeatures([
        { type: 'Feature', id, properties: { mode: 'linestring' }, geometry: { type: 'LineString', coordinates: doc.line.map(round) } },
      ])
      if (added?.valid) draw.selectFeature(id)
      return
    }
    draw.clear()
    draw.setMode('static')
  }, [])

  const attach = useCallback(
    (target: maplibregl.Map) => {
      const state = useStudioStore.getState
      ensureArrow(target)
      const below = firstSymbolLayerId(target)
      const layout = { 'line-cap': 'round', 'line-join': 'round' } as const
      target.addSource(SOURCE, { type: 'geojson', data: drawing(state().doc.line, state().vertex) })
      target.addLayer({ id: 'studio-line-case', type: 'line', source: SOURCE, layout, paint: { 'line-color': colors.ground, 'line-width': 9 } }, below)
      target.addLayer({ id: LINE, type: 'line', source: SOURCE, layout, paint: { 'line-color': getRouteColor(state().details.colorIndex), 'line-width': 6 } }, below)
      target.addLayer(
        {
          id: 'studio-line-arrow',
          type: 'symbol',
          source: SOURCE,
          layout: { 'symbol-placement': 'line', 'symbol-spacing': 80, 'icon-image': ARROW, 'icon-size': 0.75, 'icon-allow-overlap': true, 'icon-ignore-placement': true },
        },
        below,
      )

      const snap: SnapToCustom = (event) => {
        if (!state().snap) return undefined
        const metersPerPixel = (40_075_017 * Math.cos((event.lat * Math.PI) / 180)) / (512 * 2 ** target.getZoom())
        const point = snapTo(publishedRef.current, [event.lng, event.lat], REACH * metersPerPixel)
        return point && round(point)
      }
      // Terra Draw types colours as hex; MapLibre, which paints them, reads any CSS colour.
      const ground = colors.ground as HexColor
      const ink = colors.ink as HexColor
      const strong = colors.pomegranate as HexColor
      const draw = new TerraDraw({
        adapter: new TerraDrawMapLibreGLAdapter({ map: target, coordinatePrecision: 9 }),
        undoRedo: { modeLevel: new TerraDrawModeUndoRedo() },
        modes: [
          new TerraDrawLineStringMode({
            pointerDistance: REACH,
            snapping: { toCustom: snap },
            showCoordinatePoints: true,
            styles: {
              lineStringColor: () => getRouteColor(state().details.colorIndex) as HexColor,
              lineStringWidth: 5,
              coordinatePointColor: ground,
              coordinatePointWidth: 4,
              coordinatePointOutlineColor: ink,
              coordinatePointOutlineWidth: 2,
              closingPointColor: strong,
              closingPointWidth: 7,
              closingPointOutlineColor: ground,
              closingPointOutlineWidth: 2,
              snappingPointColor: strong,
              snappingPointWidth: 5,
              snappingPointOutlineColor: ground,
              snappingPointOutlineWidth: 2,
            },
          }),
          new TerraDrawSelectMode({
            pointerDistance: REACH,
            allowManualDeselection: false,
            keyEvents: null,
            flags: {
              linestring: {
                feature: {
                  draggable: false,
                  coordinates: { draggable: true, deletable: true, midpoints: { draggable: true }, snappable: { toCustom: snap } },
                },
              },
            },
            styles: {
              // The studio's own layer draws the line, with its case and arrows.
              selectedLineStringOpacity: 0,
              selectionPointColor: ground,
              selectionPointWidth: 6,
              selectionPointOutlineColor: ink,
              selectionPointOutlineWidth: 2,
              midPointColor: ink,
              midPointWidth: 3,
              midPointOpacity: 0.55,
              midPointOutlineColor: ground,
              midPointOutlineWidth: 1,
            },
          }),
        ],
      })

      const current = () => draw.getSnapshot().find((feature) => feature.geometry.type === 'LineString') as Feature<LineString> | undefined
      const report = () => {
        if (state().tool !== 'draw') return
        const feature = draw.getModeState() === 'drawing' ? current() : undefined
        // The last point is not placed yet: it follows the pointer.
        const placed = feature ? feature.geometry.coordinates.length - 1 : 0
        state().setPen({
          points: placed,
          canUndo: draw.canUndo(),
          canRedo: draw.canRedo(),
          undo: () => draw.undo(),
          redo: () => draw.redo(),
          // Terra Draw finishes a line on Enter; a button has to press it.
          finish: () => target.getCanvas().dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter' })),
        })
      }

      draw.on('change', () => {
        if (state().tool === 'edit') {
          const feature = current()
          if (feature) paint(target, feature.geometry.coordinates as LngLat[], null)
        }
        report()
      })
      draw.on('history', report)
      draw.on('finish', (id, context) => {
        const geometry = draw.getSnapshotFeature(id)?.geometry
        if (geometry?.type !== 'LineString') return
        const coordinates = geometry.coordinates as LngLat[]
        if (context.action === 'draw') {
          // Out of Terra Draw's own call before the line is taken from it.
          queueMicrotask(() => state().finishDrawing(coordinates))
        } else {
          given.current = coordinates
          state().setLine(coordinates)
        }
      })

      draw.start()
      drawRef.current = draw
      hand()
      report()

      target.addLayer({
        id: 'studio-line-vertex',
        type: 'circle',
        source: SOURCE,
        filter: ['==', ['geometry-type'], 'Point'],
        paint: { 'circle-radius': 9, 'circle-color': colors.pomegranate, 'circle-stroke-color': colors.ground, 'circle-stroke-width': 2.5 },
      })

      return () => {
        drawRef.current = null
        given.current = null
        state().setPen(null)
        try {
          draw.stop()
        } catch {
          // A style swap already dropped its layers, or the map is gone.
        }
        detach(target, LAYERS, [SOURCE])
      }
    },
    [colors, hand, paint],
  )
  useMapLayer(attach)

  useEffect(() => {
    hand()
    if (tool !== 'draw') useStudioStore.getState().setPen(null)
  }, [tool, line, hand])

  useEffect(() => paint(map, line, vertex), [map, line, vertex, paint])

  useEffect(() => {
    if (map.getLayer(LINE)) map.setPaintProperty(LINE, 'line-color', getRouteColor(colorIndex))
  }, [map, colorIndex])

  // Pressing a point picks it, so that it can be removed without a right button.
  useEffect(() => {
    if (tool !== 'edit') return
    const onClick = (event: maplibregl.MapMouseEvent) => {
      const { doc, setVertex } = useStudioStore.getState()
      let best = { index: -1, distance: REACH }
      doc.line?.forEach((point, index) => {
        const distance = map.project(point).dist(event.point)
        if (distance <= best.distance) best = { index, distance }
      })
      setVertex(best.index === -1 ? null : best.index)
    }
    map.on('click', onClick)
    return () => {
      map.off('click', onClick)
    }
  }, [map, tool])

  return null
}
