import { api as client, API_V1, dataOf, listOf, type ApiEnvelope } from '@/Lib/api'
import type { FeatureCollection, RouteProperties, StopProperties } from '../_types'
import type { ActivityLog, Draft, PublishedRoute, RouteStop, StudioDraftPayload } from '../_types/admin'

/** One search row: a route or a stop from our own tables. */
export interface TransitSearchResult {
  type: 'route' | 'stop'
  id: string
  nameAr: string
  nameEn?: string
  cityId: string
  coordinates?: [number, number]
}

/** A geocoder POI, as the search box draws it. */
export interface GeocoderPoi {
  name: string
  category?: string | null
  district?: string | null
  city?: string | null
  address?: string | null
  lat: number
  lng: number
}

export interface NearbyStop {
  id: string
  nameAr: string
  cityId: string
  coordinates: [number, number]
  routes: Array<{ id: string; name_ar: string }>
}

export interface MapDataResponse {
  routes: FeatureCollection<RouteProperties>
  stops: FeatureCollection<StopProperties>
}

export interface ImportCandidate {
  name_ar: string
  name_en: string | null
  price: number | null
  notes: string | null
  geojson: unknown
  vertex_count: number
  stop_count: number
  bounds: [number, number, number, number] | null
  warnings: string[]
  source: { doc_name: string; doc_description: string | null }
  suggested_city_id: string | null
}

export interface ImportPreview {
  routes: ImportCandidate[]
  mid: string | null
}

export interface ImportPublishPayload {
  city_id: string
  name_ar: string
  name_en: string | null
  price: number | null
  color_index: number
  notes: string | null
  geojson: unknown
  mode: 'draft' | 'direct'
  source_mid: string | null
}

export interface RouteUpdatePayload {
  name_ar?: string
  name_en?: string | null
  color_index?: number
  price_new?: number | null
}

/** One typed client for the transit resources the map, admin, studio and dashboard read. */
export const transitApi = {
  async mapData(cityId: string, signal?: AbortSignal): Promise<MapDataResponse> {
    return dataOf(await client.get<ApiEnvelope<MapDataResponse> | MapDataResponse>(`${API_V1}/cities/${cityId}/map-data`, { signal }))
  },

  async routes(cityId: string, signal?: AbortSignal): Promise<RouteProperties[]> {
    return listOf(await client.get<RouteProperties[] | ApiEnvelope<RouteProperties[]>>(`${API_V1}/cities/${cityId}/routes`, { signal }))
  },

  async nearbyStops(lat: number, lng: number, radius: number, signal?: AbortSignal): Promise<NearbyStop[]> {
    return listOf(await client.get<NearbyStop[] | ApiEnvelope<NearbyStop[]>>(`${API_V1}/stops/nearby`, { params: { lat, lng, radius }, signal }))
  },

  async search(q: string, cityId: string, signal?: AbortSignal): Promise<{ routes: TransitSearchResult[]; stops: TransitSearchResult[] }> {
    return dataOf(await client.get<ApiEnvelope<{ routes: TransitSearchResult[]; stops: TransitSearchResult[] }> | { routes: TransitSearchResult[]; stops: TransitSearchResult[] }>(`${API_V1}/search`, { params: { q, city_id: cityId }, signal }))
  },

  async geocoderPois(q: string, cityId: string, signal?: AbortSignal): Promise<{ places: GeocoderPoi[] }> {
    const res = await client.get<ApiEnvelope<GeocoderPoi[]> & { places?: GeocoderPoi[] }>(`${API_V1}/geo/poi`, { params: { q, city_id: cityId }, signal })
    return { places: res.data ?? res.places ?? [] }
  },

  async routeDrafts(): Promise<Draft[]> {
    return listOf(await client.get<Draft[] | ApiEnvelope<Draft[]>>(`${API_V1}/admin/route-drafts`))
  },

  async adminRoutes(): Promise<PublishedRoute[]> {
    return listOf(await client.get<PublishedRoute[] | ApiEnvelope<PublishedRoute[]>>(`${API_V1}/admin/routes`))
  },

  async adminRouteLogs(): Promise<ActivityLog[]> {
    return listOf(await client.get<ActivityLog[] | ApiEnvelope<ActivityLog[]>>(`${API_V1}/admin/routes/logs`))
  },

  routeGeoJson(routeId: string): Promise<unknown> {
    return client.get(`${API_V1}/admin/routes/${routeId}/geojson`)
  },

  async routeStops(routeId: string): Promise<RouteStop[]> {
    return listOf(await client.get<RouteStop[] | ApiEnvelope<RouteStop[]>>(`${API_V1}/admin/routes/${routeId}/stops`))
  },

  updateRouteStatus(routeId: string, status: string): Promise<unknown> {
    return client.post(`${API_V1}/admin/routes/${routeId}/status`, { status })
  },

  moveRoute(routeId: string, cityId: string): Promise<unknown> {
    return client.post(`${API_V1}/admin/routes/${routeId}/move`, { city_id: cityId })
  },

  combineRoutes(payload: { route_a_id: string; route_b_id: string; name_ar: string; name_en: string | null; price: number | null }): Promise<unknown> {
    return client.post(`${API_V1}/admin/routes/combine`, payload)
  },

  splitRoute(payload: { route_id: string; split_stop_id: string; name_a_ar: string; name_a_en: string | null; name_b_ar: string; name_b_en: string | null }): Promise<unknown> {
    return client.post(`${API_V1}/admin/routes/split`, payload)
  },

  updateRoute(routeId: string, payload: RouteUpdatePayload): Promise<unknown> {
    return client.put(`${API_V1}/admin/routes/${routeId}`, payload)
  },

  deleteRoute(routeId: string): Promise<unknown> {
    return client.delete(`${API_V1}/admin/routes/${routeId}`)
  },

  async importPreview(body: FormData | { url: string; city_id?: string }): Promise<ImportPreview> {
    const res = await client.post<ApiEnvelope<ImportPreview['routes'], Record<string, never>, { mid: string | null }> & Partial<ImportPreview>>(`${API_V1}/admin/routes/import-preview`, body)
    return {
      mid: res.meta?.mid ?? res.mid ?? null,
      routes: res.data ?? res.routes ?? [],
    }
  },

  // `data` is the pending draft (the default mode) or, with mode=direct, the
  // published route; the old draft_id / route keys are the fallback.
  async importPublish(payload: ImportPublishPayload): Promise<{ draft_id?: number; route?: { id: string; city_id: string } }> {
    const res = await client.post<ApiEnvelope<{ id: number | string; city_id: string }> & { draft_id?: number; route?: { id: string; city_id: string } }>(`${API_V1}/admin/routes/import-publish`, payload)
    if (payload.mode === 'direct') {
      return { route: res.route ?? (res.data as { id: string; city_id: string } | undefined) }
    }
    return { draft_id: res.draft_id ?? (typeof res.data?.id === 'number' ? res.data.id : undefined) }
  },

  async studioRoute(id: string): Promise<StudioDraftPayload> {
    return dataOf(await client.get<ApiEnvelope<StudioDraftPayload> | StudioDraftPayload>(`${API_V1}/studio/routes/${id}`))
  },

  async studioRouteFromRoute(id: string): Promise<StudioDraftPayload> {
    return dataOf(await client.get<ApiEnvelope<StudioDraftPayload> | StudioDraftPayload>(`${API_V1}/studio/routes/${id}/from-route`))
  },

  async saveStudioRoute(id: number | null, payload: Record<string, unknown>): Promise<{ id?: number }> {
    const res = id
      ? await client.put<ApiEnvelope<{ id?: number }> | { id?: number }>(`${API_V1}/studio/routes/${id}`, payload)
      : await client.post<ApiEnvelope<{ id?: number }> | { id?: number }>(`${API_V1}/studio/routes`, payload)
    return dataOf(res)
  },
}
