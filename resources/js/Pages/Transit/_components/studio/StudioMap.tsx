import { useEffect, useMemo } from 'react'
import maplibregl from 'maplibre-gl'
import { geometryPositions, type Bounds } from '@/Components/map/geo'
import { useMap } from '@/Components/map/MapContext'
import type { LngLat } from '../../_lib/metric'
import type { KnownStop } from '../../_lib/studio'
import { useStudioStore } from '../../_store/useStudioStore'
import type { FeatureCollection, RouteProperties, StopPlace } from '../../_types'
import Camera from '../map/Camera'
import CityCanvas from '../map/CityCanvas'
import LinesLayer from '../map/LinesLayer'
import PlacesLayer from '../map/PlacesLayer'
import DrawLayer from './DrawLayer'
import StopsLayer from './StopsLayer'

/** A contributor is often standing on the line they are drawing. */
function MyLocation() {
  const map = useMap()
  useEffect(() => {
    const control = new maplibregl.GeolocateControl({ positionOptions: { enableHighAccuracy: true }, trackUserLocation: true })
    map.addControl(control, 'bottom-right')
    return () => {
      if (map.hasControl(control)) map.removeControl(control)
    }
  }, [map])
  return null
}

interface StudioMapProps {
  bounds: Bounds
  /** The published network, without the line being edited. */
  lines: FeatureCollection<RouteProperties>
  places: StopPlace[]
  known: KnownStop[]
}

export default function StudioMap({ bounds, lines, places, known }: StudioMapProps) {
  const opened = useStudioStore((state) => state.opened)
  const tool = useStudioStore((state) => state.tool)
  const busy = useStudioStore((state) => state.tool !== 'look' || state.doc.line !== null)

  const published = useMemo(() => lines.features.map((feature) => geometryPositions(feature.geometry) as LngLat[]), [lines])
  const everyLine = useMemo(() => lines.features.map((feature) => feature.properties.id), [lines])
  // Keyed by `opened` alone: the camera goes to stored work once and never chases the drawing.
  const target = useMemo(() => {
    const { line } = useStudioStore.getState().doc
    return opened > 0 && line ? { key: `opened:${opened}`, positions: line } : null
  }, [opened])

  return (
    <CityCanvas bounds={bounds}>
      <LinesLayer lines={lines} focus={busy ? [] : null} />
      <PlacesLayer places={places} focus={tool === 'stops' ? everyLine : busy ? [] : null} selectedId={null} />
      <DrawLayer published={published} />
      <StopsLayer known={known} />
      <MyLocation />
      <Camera bounds={bounds} target={target} />
    </CityCanvas>
  )
}
