import type { Geometry } from 'geojson'
import { geometryPositions } from '@/Components/map/geo'
import type { StopPlace } from '../_types'
import { nearestOnLine, type LngLat } from './metric'

/** A line's places in the order the line reaches them: the payload carries no order. */
export function placesAlong(geometry: Geometry | null, places: readonly StopPlace[]): StopPlace[] {
  const path = geometryPositions(geometry) as LngLat[]
  if (path.length === 0) return [...places]
  return places
    .map((place) => ({ place, along: nearestOnLine(path, place.coordinates).along }))
    .sort((a, b) => a.along - b.along)
    .map(({ place }) => place)
}
