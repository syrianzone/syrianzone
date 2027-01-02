import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { BottomSheet } from '@/Components/BottomSheet'
import AdminLayout from '@/Components/admin/AdminLayout'
import { normalizeFeatureCollection } from '@/Components/map/geo'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/Components/ui/tabs'
import { useAuth } from '@/Contexts/AuthContext'
import { notify } from '@/Lib/notify'
import { useCan } from '@/Lib/useCan'
import { useIsMobile } from '@/Lib/useIsMobile'
import type { AdminShape } from '../_components/admin/AdminMap'
import { DraftList, DraftView, nextPending, type DraftFilter } from '../_components/admin/Drafts'
import { Logs } from '../_components/admin/Logs'
import { RouteList, RouteView } from '../_components/admin/Routes'
import { useAdminDrafts, useMapData } from '../_hooks/useMapData'
import { useAdminActions, useAdminCities, useAdminLogs, useAdminRoutes, useRouteGeoJson } from '../_hooks/useTransitAdmin'
import type { Draft } from '../_types/admin'
import ImportTab from './ImportTab'
import '../transit.css'

const loadMap = () => import('../_components/admin/AdminMap')
const AdminMap = lazy(loadMap)

function TransitAdmin() {
  const can = useCan()
  const { canInCity, allowedTransitCities } = useAuth()
  const canReviewDrafts = can('transit.review_drafts')
  const canApproveDrafts = can('transit.approve')
  const canRejectDrafts = can('transit.reject')
  const canEditRoutes = can('transit.edit_routes')
  const canDeleteRoutes = can('transit.delete_routes')

  const [tab, setTab] = useState(canReviewDrafts ? 'drafts' : 'routes')
  const [filter, setFilter] = useState<DraftFilter>({ status: 'all', city: 'all' })
  const [draftId, setDraftId] = useState<number | null>(null)
  const [color, setColor] = useState(0)
  const [routeId, setRouteId] = useState<string | null>(null)
  const [preview, setPreview] = useState<{ geojson: unknown; colorIndex: number; cityId?: string } | null>(null)

  const queryClient = useQueryClient()
  const actions = useAdminActions()
  const drafts = useAdminDrafts(canReviewDrafts)
  const routes = useAdminRoutes(tab === 'routes')
  const logs = useAdminLogs(tab === 'logs')
  const { data: allCities = [] } = useAdminCities()

  const allowed = allowedTransitCities()
  const cities = allowed === null ? allCities : allCities.filter((city) => allowed.includes(city.id))
  const draft = tab === 'drafts' ? (drafts.data?.find((row) => row.id === draftId) ?? null) : null
  const route = tab === 'routes' ? (routes.data?.find((row) => row.id === routeId) ?? null) : null
  const { data: routeGeoJson } = useRouteGeoJson(route?.id ?? null)
  const { data: network } = useMapData(draft?.city_id ?? route?.city_id ?? (tab === 'import' ? preview?.cityId : undefined))

  useEffect(() => {
    // A failure here shows again when lazy() imports it for real.
    loadMap().catch(() => {})
  }, [])

  const shape = useMemo<AdminShape | null>(() => {
    if (draft) return { key: `draft:${draft.id}`, data: normalizeFeatureCollection(draft.geojson), colorIndex: color, replaces: draft.route_id }
    if (route && routeGeoJson) return { key: `route:${route.id}`, data: normalizeFeatureCollection(routeGeoJson), colorIndex: route.color_index ?? 0, replaces: route.id }
    if (tab === 'import' && preview?.geojson) {
      const data = normalizeFeatureCollection(preview.geojson)
      return { key: `import:${JSON.stringify(data.features[0]?.geometry).slice(0, 80)}`, data, colorIndex: preview.colorIndex, replaces: null }
    }
    return null
  }, [draft, color, route, routeGeoJson, tab, preview])

  const openDraft = (next: Draft | null) => {
    setDraftId(next?.id ?? null)
    // The contributor's own colour, until the reviewer picks another.
    setColor(next?.color_index ?? 0)
  }

  const narrow = useIsMobile('lg')
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])

  const panel = (
    <Tabs value={tab} onValueChange={setTab}>
      {allowed !== null && <p className="px-4 pt-3 text-xs text-muted-foreground">محافظاتك: {cities.map((city) => city.nameAr).join('، ')}</p>}
      <div className="p-4 pb-0">
        <TabsList dir="rtl" className="w-full">
          {canReviewDrafts && (
            <TabsTrigger value="drafts" className="flex-1">المسودات</TabsTrigger>
          )}
          <TabsTrigger value="routes" className="flex-1">الخطوط</TabsTrigger>
          {canReviewDrafts && (
            <TabsTrigger value="import" className="flex-1">استيراد</TabsTrigger>
          )}
          <TabsTrigger value="logs" className="flex-1">السجل</TabsTrigger>
        </TabsList>
      </div>

      {canReviewDrafts && (
        <TabsContent value="drafts" className="mt-0">
          {draft ? (
            <DraftView
              key={draft.id}
              draft={draft}
              color={color}
              onColor={setColor}
              can={{
                approve: canApproveDrafts && canInCity('transit.approve', draft.city_id),
                reject: canRejectDrafts && canInCity('transit.reject', draft.city_id),
                edit: canInCity('transit.edit_routes', draft.city_id),
              }}
              actions={actions}
              onBack={() => openDraft(null)}
              onDecided={(decided) => openDraft(nextPending(drafts.data ?? [], filter, decided.id))}
            />
          ) : (
            <DraftList drafts={drafts.data ?? []} loading={drafts.isLoading} failed={drafts.isError} filter={filter} onFilter={setFilter} onOpen={openDraft} />
          )}
        </TabsContent>
      )}

      <TabsContent value="routes" className="mt-0">
        {route && (
          <RouteView
            key={route.id}
            route={route}
            cities={cities}
            canEdit={canEditRoutes && canInCity('transit.edit_routes', route.city_id)}
            canDelete={canDeleteRoutes && canInCity('transit.delete_routes', route.city_id)}
            actions={actions}
            onBack={() => setRouteId(null)}
          />
        )}
        {/* Kept while a line is open, so its filters are there on the way back. */}
        <div hidden={route !== null}>
          <RouteList routes={routes.data ?? []} cities={cities} loading={routes.isLoading} failed={routes.isError} canEdit={canEditRoutes} actions={actions} onOpen={(next) => setRouteId(next.id)} />
        </div>
      </TabsContent>

      {canReviewDrafts && (
        <TabsContent value="import" className="mt-0 pt-4">
          <ImportTab
            cities={cities}
            canReview={canReviewDrafts}
            canEdit={canEditRoutes}
            canApprove={canApproveDrafts}
            showToast={(message, ok = true) => (ok ? notify.success(message) : notify.error(message))}
            onPreview={(geojson, colorIndex, cityId) => setPreview((last) => ({ geojson, colorIndex, cityId: cityId ?? last?.cityId }))}
            onDraftCreated={() => {
              void queryClient.invalidateQueries({ queryKey: ['admin-drafts'] })
              setTab('drafts')
            }}
            onRoutePublished={(published) => {
              for (const key of ['admin-routes', 'mapData', 'routes']) void queryClient.invalidateQueries({ queryKey: [key] })
              setRouteId(published?.id ?? null)
              setTab('routes')
            }}
          />
        </TabsContent>
      )}

      <TabsContent value="logs" className="mt-0 pt-2">
        <Logs logs={logs.data ?? []} loading={logs.isLoading} failed={logs.isError} />
      </TabsContent>
    </Tabs>
  )

  return (
    <div className="transit-root flex h-full overflow-hidden">
      {mounted && narrow ? (
        <BottomSheet hideBreakpoint="lg" initialHeight={420}>{panel}</BottomSheet>
      ) : (
        <aside aria-label="خطوط النقل ومسوداتها" className="hidden w-[26rem] shrink-0 overflow-y-auto border-e border-border bg-card [scrollbar-width:thin] lg:block">
          {panel}
        </aside>
      )}
      <div className="relative min-w-0 flex-1 overflow-hidden bg-muted">
        <Suspense fallback={null}>
          <AdminMap shape={shape} network={network} />
        </Suspense>
      </div>
    </div>
  )
}

export default function TransitAdminPage() {
  return (
    <AdminLayout
      title="إدارة النقل"
      subtitle="مراجعة خطوط النقل وإدارتها"
      activeSection="transit"
      publicHref="/transit"
      publicLabel="خريطة النقل"
      fullBleed
    >
      <TransitAdmin />
    </AdminLayout>
  )
}
