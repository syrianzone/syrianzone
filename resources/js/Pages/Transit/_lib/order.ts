import type { Geometry } from 'geojson'
import { geometryPositions } from '@/Components/map/geo'
import type { StopPlace } from '../_types'
import { metersBetween, type LngLat } from './metric'

/** A line's places in the order the line reaches them: the payload carries no order. */
export function placesAlong(geometry: Geometry | null, places: readonly StopPlace[]): StopPlace[] {
  const path = geometryPositions(geometry) as LngLat[]
  const reached = (place: StopPlace) => {
    let at = 0
    let best = Infinity
    path.forEach((point, i) => {
      const meters = metersBetween(point, place.coordinates)
      if (meters < best) {
        best = meters
        at = i
      }
    })
    return at
  }
  return places
    .map((place) => ({ place, at: reached(place) }))
    .sort((a, b) => a.at - b.at)
    .map(({ place }) => place)
}
