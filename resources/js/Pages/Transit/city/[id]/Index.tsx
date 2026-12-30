import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from '@inertiajs/react'
import { BottomSheet } from '@/Components/BottomSheet'
import type { Bounds } from '@/Components/map/geo'
import { Button } from '@/Components/ui/button'
import type { TransitCity } from '@/Domain/transit/types'
import MainLayout from '@/Layouts/MainLayout'
import { useIsMobile } from '@/Lib/useIsMobile'
import { TransitPanel } from '../../_components/panel/TransitPanel'
import { useMapData, useRoutes } from '../../_hooks/useMapData'
import { useSavedCity } from '../../_hooks/useSavedCity'
import { useUserLocation } from '../../_hooks/useUserLocation'
import { CityContext, type CityData } from '../../_lib/city'
import type { LngLat } from '../../_lib/metric'
import { buildNetwork, planTrips } from '../../_lib/planner'
import { endsAtMe, readQuery, writeQuery } from '../../_lib/url'
import { useTransitStore, type Endpoint } from '../../_store/useTransitStore'
import type { FeatureCollection, RouteProperties, StopPlace } from '../../_types'
import '../../transit.css'

// The map only renders once the city's data is in; starting its download with
// the page lets the two load side by side.
const loadMap = () => import('../../_components/map/TransitMap')
const TransitMap = lazy(loadMap)

const NO_LINES: FeatureCollection<RouteProperties> = { type: 'FeatureCollection', features: [] }
const NO_PLACES: StopPlace[] = []

interface CityPageProps {
  id: string
  city?: TransitCity
  cities?: TransitCity[]
  routes?: RouteProperties[]
  lastUpdated?: string | null
}

export default function CityPage(props: CityPageProps) {
  const { id, city } = props
  if (!city?.bounds) {
    return (
      <MainLayout>
        <div className="flex h-full flex-col items-center justify-center gap-4 p-6 text-center">
          <h1 className="text-lg font-bold text-foreground">لا خريطة لهذه المدينة بعد</h1>
          <Button asChild variant="outline">
            <Link href="/transit">كل المحافظات</Link>
          </Button>
        </div>
      </MainLayout>
    )
  }
  // Keyed by city: nothing of one city's page may survive into another's.
  return <CityMapPage key={id} {...props} city={city} bounds={city.bounds} />
}

const NOT_WAITING = { from: false, to: false }
const me = (coordinates: LngLat): Endpoint => ({ coordinates, label: 'موقعي الحالي', mine: true })

/** The page's state and its query string, kept saying the same thing. */
function useUrl(cityId: string, mine: CityData['location']['point']) {
  const { view, from, to, restore } = useTransitStore()
  const ready = useRef(false)
  const mineRef = useRef(mine)
  mineRef.current = mine
  // The ends the address gives as the visitor's location while it is not known
  // yet: it is read after mount, and may take a fix.
  const waiting = useRef(NOT_WAITING)

  useEffect(() => {
    const read = () => {
      const point = mineRef.current
      waiting.current = point ? NOT_WAITING : endsAtMe(window.location.search)
      restore(readQuery(window.location.search, point ? me(point) : null))
    }
    read()
    window.addEventListener('popstate', read)
    return () => window.removeEventListener('popstate', read)
  }, [cityId, restore])

  useEffect(() => {
    const ends = waiting.current
    if (!mine || !(ends.from || ends.to)) return
    waiting.current = NOT_WAITING
    const now = useTransitStore.getState()
    // An end chosen in the meantime stays.
    restore({ view: now.view, from: now.from ?? (ends.from ? me(mine) : null), to: now.to ?? (ends.to ? me(mine) : null) })
  }, [mine, restore])

  useEffect(() => {
    // The first pass sees the state from before the URL was read.
    if (!ready.current) {
      ready.current = true
      return
    }
    const target = `/transit/city/${cityId}${writeQuery({ view, from, to }, waiting.current)}`
    if (window.location.pathname + window.location.search !== target) window.history.pushState({ ...window.history.state }, '', target)
  }, [cityId, view, from, to])
}

function CityMapPage({ id, city, bounds, cities = [], routes: sentRoutes, lastUpdated = null }: CityPageProps & { city: TransitCity; bounds: Bounds }) {
  const { data, loading, error } = useMapData(id)
  const { data: routes = [] } = useRoutes(id, sentRoutes)
  const location = useUserLocation()
  const saved = useSavedCity(city)
  const { from, to, tripId } = useTransitStore()
  useUrl(id, location.point)

  useEffect(() => {
    // A failure here shows again when lazy() imports it for real.
    loadMap().catch(() => {})
  }, [])

  const stopNames = useMemo(() => new Map(data?.stops.features.map(({ properties }) => [properties.id, properties.nameAr])), [data])
  const network = useMemo(() => (data ? buildNetwork(data.routes.features, data.places ?? NO_PLACES) : null), [data])
  const trips = useMemo(() => (network && from && to ? planTrips(network, from.coordinates, to.coordinates) : null), [network, from, to])

  const value = useMemo<CityData>(
    () => ({
      city,
      cities,
      routes,
      lastUpdated,
      lines: data?.routes ?? NO_LINES,
      places: data?.places ?? NO_PLACES,
      stopNames,
      network,
      loading,
      error,
      location,
      saved,
      trips,
      trip: trips?.find((trip) => trip.id === tripId) ?? trips?.[0] ?? null,
    }),
    [city, cities, routes, lastUpdated, data, stopNames, network, loading, error, location, saved, trips, tripId],
  )

  // The server renders the wide layout; the sheet takes the panel over after
  // mount, so there is only ever one copy of it on the page.
  const narrow = useIsMobile('sm')
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  const sheet = mounted && narrow

  return (
    <MainLayout>
      <CityContext.Provider value={value}>
        <h1 className="sr-only">خطوط السرافيس في {city.nameAr} — خريطة ومسارات وأجرة</h1>
        <div className="transit-root flex h-full">
          {sheet ? (
            <BottomSheet>
              <TransitPanel />
            </BottomSheet>
          ) : (
            <aside aria-label="خطوط المدينة" className="hidden w-96 shrink-0 overflow-y-auto border-e [scrollbar-width:thin] border-border bg-card sm:block">
              <TransitPanel />
            </aside>
          )}
          <div className="relative min-w-0 flex-1 overflow-hidden bg-muted">
            {data && saved.map !== undefined ? (
              <Suspense fallback={<MapNote>جاري تحميل الخريطة…</MapNote>}>
                <TransitMap bounds={bounds} saved={saved.map} />
              </Suspense>
            ) : (
              <MapNote>{error ?? 'جاري تحميل الخريطة…'}</MapNote>
            )}
          </div>
        </div>
      </CityContext.Provider>
    </MainLayout>
  )
}

function MapNote({ children }: { children: string }) {
  return (
    <div role="status" className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-muted-foreground">
      {children}
    </div>
  )
}
