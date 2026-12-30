import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { BottomSheet } from '@/Components/BottomSheet'
import { geometryPositions } from '@/Components/map/geo'
import { useIsMobile } from '@/Lib/useIsMobile'
import DrawToolbar from '../_components/studio/DrawToolbar'
import StudioPanel from '../_components/studio/StudioPanel'
import { useMapData } from '../_hooks/useMapData'
import { useStudioSession } from '../_hooks/useStudioSession'
import type { LngLat } from '../_lib/metric'
import { resembles, type KnownStop } from '../_lib/studio'
import { useStudioStore } from '../_store/useStudioStore'
import type { FeatureCollection, RouteProperties } from '../_types'
import TransitLayout from '../layout'

const loadMap = () => import('../_components/studio/StudioMap')
const StudioMap = lazy(loadMap)

function Studio() {
  const session = useStudioSession()
  const { city } = session
  const line = useStudioStore((state) => state.doc.line)
  const editingRouteId = useStudioStore((state) => state.editingRouteId)
  const submitted = useStudioStore((state) => state.submittedDraftId !== null)
  const { data, error } = useMapData(city?.id)

  useEffect(() => {
    // A failure here shows again when lazy() imports it for real.
    loadMap().catch(() => {})
  }, [])

  // The line being edited is drawn from the document, not a second time below it.
  const lines = useMemo<FeatureCollection<RouteProperties>>(
    () => ({ type: 'FeatureCollection', features: (data?.routes.features ?? []).filter((feature) => feature.properties.id !== editingRouteId) }),
    [data, editingRouteId],
  )
  const known = useMemo<KnownStop[]>(
    () =>
      (data?.stops.features ?? []).flatMap(({ geometry, properties }) =>
        geometry.type === 'Point' ? [{ id: String(properties.id), nameAr: properties.nameAr, coordinates: geometry.coordinates as LngLat }] : [],
      ),
    [data],
  )
  const published = useMemo(
    () => lines.features.map((feature) => ({ nameAr: feature.properties.nameAr, line: geometryPositions(feature.geometry) as LngLat[] })),
    [lines],
  )
  // A published line often shares its streets with the way back, so only new lines are compared.
  const twin = useMemo(() => (line && line.length >= 2 && !editingRouteId ? resembles(line, published) : null), [line, published, editingRouteId])

  const narrow = useIsMobile('sm')
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  const panel = <StudioPanel session={session} twin={twin} />

  return (
    <div className="flex h-full">
      <h1 className="sr-only">استوديو خطوط السرافيس{city ? ` في ${city.nameAr}` : ''}</h1>
      {mounted && narrow ? (
        <BottomSheet>{panel}</BottomSheet>
      ) : (
        <aside aria-label="بيانات الخط" className="hidden w-96 shrink-0 overflow-y-auto border-e border-border bg-card [scrollbar-width:thin] sm:block">
          {panel}
        </aside>
      )}
      <div className="relative min-w-0 flex-1 overflow-hidden bg-muted">
        {/* Drawing works without the published network, so its failure does not hide the map. */}
        {city?.bounds && (data || error) ? (
          <Suspense fallback={<Waiting />}>
            {/* Keyed by city: the map is bound to one city's extent. */}
            <StudioMap key={city.id} bounds={city.bounds} lines={lines} places={data?.places ?? []} known={known} />
            {!submitted && <DrawToolbar />}
          </Suspense>
        ) : (
          <Waiting />
        )}
      </div>
    </div>
  )
}

function Waiting() {
  return (
    <div role="status" className="absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">
      جاري تحميل الخريطة…
    </div>
  )
}

export default function TransitStudioPage() {
  return (
    <TransitLayout>
      <Studio />
    </TransitLayout>
  )
}
