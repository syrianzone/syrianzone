import { useMemo } from 'react'
import type { FeatureCollection } from 'geojson'
import { geometryPositions, type Bounds } from '@/Components/map/geo'
import type { MapDataResponse } from '../../_lib/api'
import type { LngLat } from '../../_lib/metric'
import type { FeatureCollection as Lines, RouteProperties } from '../../_types'
import Camera from '../map/Camera'
import CityCanvas from '../map/CityCanvas'
import LinesLayer from '../map/LinesLayer'
import PlacesLayer from '../map/PlacesLayer'
import ShapeLayer from './ShapeLayer'

const SYRIA: Bounds = [[35.6, 32.3], [42.4, 37.35]]
const NONE: string[] = []

/** The line being reviewed: what it is, how it is drawn, and the published line it replaces. */
export interface AdminShape {
  key: string
  data: FeatureCollection
  colorIndex: number
  replaces: string | null
}

/** The line under review over the published network of its city. */
export default function AdminMap({ shape, network }: { shape: AdminShape | null; network: MapDataResponse | null }) {
  const replaces = shape?.replaces ?? null
  const lines = useMemo<Lines<RouteProperties>>(
    () => ({ type: 'FeatureCollection', features: (network?.routes.features ?? []).filter((feature) => feature.properties.id !== replaces) }),
    [network, replaces],
  )
  const target = useMemo(() => {
    const positions = shape?.data.features.flatMap((feature) => geometryPositions(feature.geometry) as LngLat[]) ?? []
    return shape && positions.length > 0 ? { key: shape.key, positions } : null
  }, [shape])

  return (
    <CityCanvas bounds={SYRIA} held={false}>
      <LinesLayer lines={lines} focus={shape ? NONE : null} />
      <PlacesLayer places={network?.places ?? []} focus={shape ? NONE : null} selectedId={null} />
      {shape && <ShapeLayer shape={shape.data} colorIndex={shape.colorIndex} />}
      <Camera bounds={SYRIA} target={target} />
    </CityCanvas>
  )
}
