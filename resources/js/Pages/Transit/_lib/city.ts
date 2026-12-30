import { createContext, useContext } from 'react'
import type { TransitCity } from '@/Domain/transit/types'
import type { SavedCity } from '../_hooks/useSavedCity'
import type { UserLocation } from '../_hooks/useUserLocation'
import type { FeatureCollection, RouteProperties, StopPlace } from '../_types'
import type { Network, Trip } from './planner'

/** Everything the panel and the map of one city read. Built once, by the page. */
export interface CityData {
  city: TransitCity
  cities: TransitCity[]
  /** The published lines. On the first paint they come with the page itself. */
  routes: RouteProperties[]
  lastUpdated: string | null
  /** The map payload; empty until it arrives. */
  lines: FeatureCollection<RouteProperties>
  places: StopPlace[]
  /** The name each stop was recorded under, by stop id. */
  stopNames: ReadonlyMap<string, string>
  network: Network | null
  loading: boolean
  error: string | null
  location: UserLocation
  saved: SavedCity
  /** The planned options, null until both ends are set, and the one on the map. */
  trips: Trip[] | null
  trip: Trip | null
}

export const CityContext = createContext<CityData | null>(null)

export function useCity(): CityData {
  const city = useContext(CityContext)
  if (!city) throw new Error('useCity must be used within the city page')
  return city
}
