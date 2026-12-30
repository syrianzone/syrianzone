import { useEffect, useRef } from 'react'
import type maplibregl from 'maplibre-gl'
import { boundsArePoint, positionsBounds, type Bounds } from '@/Components/map/geo'
import { useMap } from '@/Components/map/MapContext'
import { matchesMaxWidth } from '@/Lib/useIsMobile'
import type { LngLat } from '../../_lib/metric'

/** The part of the map the bottom sheet covers must not hold what is being shown. */
function padding(map: maplibregl.Map): maplibregl.PaddingOptions {
  const side = 48
  if (!matchesMaxWidth('sm')) return { top: side, bottom: side, left: side, right: side }
  const sheet = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sz-sheet-h')) || 0
  const height = map.getContainer().clientHeight
  // A sheet pulled over the whole map leaves nothing to fit into; keep a strip.
  return { top: side, left: 32, right: 32, bottom: Math.min(sheet + 24, Math.max(0, height - side - 120)) }
}

const still = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

interface CameraProps {
  bounds: Bounds
  /** What the view is about, or null for the whole city. A new `key` moves the camera. */
  target: { key: string; positions: LngLat[] } | null
}

export default function Camera({ bounds, target }: CameraProps) {
  const map = useMap()
  const shown = useRef<string | null>(null)
  const latest = useRef({ bounds, target })
  latest.current = { bounds, target }
  const key = target?.key ?? 'city'

  useEffect(() => {
    if (shown.current === key) return
    const first = shown.current === null
    // Closing a line keeps the reader where they were looking.
    const returning = !first && key === 'city'
    shown.current = key
    if (returning) return

    const { bounds: city, target: about } = latest.current
    const extent = about ? positionsBounds(about.positions) : city
    if (!extent) return
    const duration = first || still() ? 0 : 650
    if (boundsArePoint(extent)) {
      map.flyTo({ center: extent[0], zoom: Math.max(15, map.getZoom()), padding: padding(map), duration })
    } else {
      map.fitBounds(extent, { padding: padding(map), maxZoom: 16, duration })
    }
  }, [map, key])

  return null
}
