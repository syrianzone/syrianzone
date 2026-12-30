import { useEffect } from 'react'
import maplibregl from 'maplibre-gl'
import { useMap } from '@/Components/map/MapContext'
import { notify } from '@/Lib/notify'
import { getRouteColor } from '../../_lib/mapColors'
import type { LngLat } from '../../_lib/metric'
import { nearestOnLine } from '../../_lib/metric'
import type { KnownStop } from '../../_lib/studio'
import { useStudioStore } from '../../_store/useStudioStore'

/** Pressing this close to a published stop, in pixels, means that stop. */
const REACH = 16

/** The stops of the line being drawn: numbered, draggable, and added by pressing the map. */
export default function StopsLayer({ known }: { known: KnownStop[] }) {
  const map = useMap()
  const stops = useStudioStore((state) => state.doc.stops)
  const active = useStudioStore((state) => state.activeStop)
  const tool = useStudioStore((state) => state.tool)
  const colorIndex = useStudioStore((state) => state.details.colorIndex)

  useEffect(() => {
    const drawing = tool === 'draw'
    const markers = stops.map((stop, index) => {
      const element = document.createElement('button')
      element.type = 'button'
      element.className = 'studio-stop'
      element.textContent = String(index + 1)
      element.setAttribute('aria-label', `الموقف ${index + 1}: ${stop.nameAr || 'بلا اسم'}`)
      element.style.setProperty('--line', getRouteColor(colorIndex))
      element.classList.toggle('is-active', stop.key === active)
      element.classList.toggle('is-idle', drawing)
      element.addEventListener('click', (event) => {
        event.stopPropagation()
        useStudioStore.getState().setActiveStop(stop.key)
      })

      const marker = new maplibregl.Marker({ element, draggable: !drawing }).setLngLat(stop.coordinates).addTo(map)
      const place = (): LngLat => {
        const { lng, lat } = marker.getLngLat()
        return [lng, lat]
      }
      marker.on('drag', () => {
        const { line } = useStudioStore.getState().doc
        if (line && line.length >= 2) marker.setLngLat(nearestOnLine(line, place()).point)
      })
      marker.on('dragend', () => useStudioStore.getState().moveStop(stop.key, place()))
      return marker
    })
    return () => markers.forEach((marker) => marker.remove())
  }, [map, stops, active, tool, colorIndex])

  useEffect(() => {
    if (tool !== 'stops') return
    const canvas = map.getCanvas()
    canvas.style.cursor = 'crosshair'
    const onClick = (event: maplibregl.MapMouseEvent) => {
      const { addStop, attachStop } = useStudioStore.getState()
      let nearest: { stop: KnownStop; distance: number } | null = null
      for (const stop of known) {
        const distance = map.project(stop.coordinates).dist(event.point)
        if (distance <= REACH && (!nearest || distance < nearest.distance)) nearest = { stop, distance }
      }
      if (!nearest) addStop([event.lngLat.lng, event.lngLat.lat])
      else if (!attachStop(nearest.stop)) notify.info('هذا الموقف مضاف إلى الخط')
    }
    map.on('click', onClick)
    return () => {
      canvas.style.cursor = ''
      map.off('click', onClick)
    }
  }, [map, tool, known])

  return null
}
