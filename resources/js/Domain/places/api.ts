import { api as client, API_V1, pageOf, type ApiEnvelope, type PaginatedEnvelope } from '@/Lib/api';
import type {
  GeoSuggestion,
  AdminPlace,
  AdminPlaceEditSuggestion,
  AdminPlaceReport,
  GridPhoto,
  Guide,
  GuidesSort,
  HotelDetail,
  HotelFeatureCollection,
  HotelListItem,
  LatLng,
  MyPlace,
  NearbyPlace,
  Paginated,
  PlaceAuditKind,
  PlaceAuditResult,
  PlaceCategory,
  PlaceDetail,
  PlaceEditSuggestionInput,
  PlaceEditSuggestionStatus,
  PlaceFeatureCollection,
  PlaceListItem,
  PlaceMergeKeepDescription,
  PlaceMergeResult,
  PlaceReportReason,
  PlaceReportStatus,
} from './types';

const base = `${API_V1}/places`;

export const api = {
  async mapData(): Promise<PlaceFeatureCollection> {
    return client.get(`${base}/map`);
  },

  async listPlaces(params: { category?: PlaceCategory; q?: string; sort?: 'newest' | 'popular'; page?: number; user_id?: number }): Promise<Paginated<PlaceListItem>> {
    return pageOf(await client.get<PaginatedEnvelope<PlaceListItem>>(base, { params }));
  },

  async geocode(q: string): Promise<{ suggestions: GeoSuggestion[] }> {
    const res = await client.get<ApiEnvelope<GeoSuggestion[]>>(`${base}/geocode`, { params: { q } });
    return { suggestions: res.data ?? [] };
  },

  async nearby(params: { lat: number; lng: number; radius_km?: number; include_pending?: boolean }): Promise<{ places: NearbyPlace[] }> {
    const res = await client.get<ApiEnvelope<NearbyPlace[]>>(`${base}/nearby`, { params });
    return { places: res.data ?? [] };
  },

  async getPlace(id: number): Promise<PlaceDetail> {
    return (await client.get<ApiEnvelope<PlaceDetail>>(`${base}/${id}`)).data;
  },

  async submitPlace(data: { name: string; category: PlaceCategory; description: string; lat: number; lng: number; photos: File[] }): Promise<{ id: number; status: 'pending' }> {
    const form = new FormData();
    form.append('name', data.name);
    form.append('category', data.category);
    form.append('description', data.description);
    form.append('lat', String(data.lat));
    form.append('lng', String(data.lng));
    data.photos.forEach((photo) => form.append('photos[]', photo));
    return (await client.post<ApiEnvelope<{ id: number; status: 'pending' }>>(base, form)).data;
  },

  async myPlaces(page?: number): Promise<Paginated<MyPlace>> {
    return pageOf(await client.get<PaginatedEnvelope<MyPlace>>(`${API_V1}/my/places`, { params: { page } }));
  },

  async updateMyPlaceLocation(id: number, coords: LatLng): Promise<{ id: number; lat: number; lng: number; status: 'pending' }> {
    return (await client.patch<ApiEnvelope<{ id: number; lat: number; lng: number; status: 'pending' }>>(`${API_V1}/my/places/${id}/location`, coords)).data;
  },

  async updateMyPlace(id: number, data: Partial<{ name: string; category: PlaceCategory; description: string }>): Promise<{ id: number; name: string; category: PlaceCategory; description: string; status: 'pending' }> {
    return (await client.patch<ApiEnvelope<{ id: number; name: string; category: PlaceCategory; description: string; status: 'pending' }>>(`${API_V1}/my/places/${id}`, data)).data;
  },

  async addMyPhoto(id: number, file: File): Promise<{ id: number; thumb_url: string; display_url: string; sort: number; place_status: 'pending' }> {
    const form = new FormData();
    form.append('photo', file);
    return (await client.post<ApiEnvelope<{ id: number; thumb_url: string; display_url: string; sort: number; place_status: 'pending' }>>(`${API_V1}/my/places/${id}/photos`, form)).data;
  },

  async deleteMyPhoto(photoId: number): Promise<{ id: number; place_status: 'pending' }> {
    return (await client.delete<ApiEnvelope<{ id: number; place_status: 'pending' }>>(`${API_V1}/my/place-photos/${photoId}`)).data;
  },

  async rotateMyPhoto(photoId: number): Promise<{ id: number; thumb_url: string; display_url: string }> {
    return (await client.post<ApiEnvelope<{ id: number; thumb_url: string; display_url: string }>>(`${API_V1}/my/place-photos/${photoId}/rotate`)).data;
  },

  async deleteMyPlace(id: number): Promise<void> {
    await client.delete(`${API_V1}/my/places/${id}`);
  },

  async resubmitMyPlace(id: number): Promise<{ id: number; status: 'pending' }> {
    return (await client.post<ApiEnvelope<{ id: number; status: 'pending' }>>(`${API_V1}/my/places/${id}/resubmit`)).data;
  },

  async guides(sort: GuidesSort): Promise<{ sort: GuidesSort; guides: Guide[] }> {
    const res = await client.get<ApiEnvelope<Guide[], Record<string, never>, { sort: GuidesSort }>>(`${API_V1}/guides`, { params: { sort } });
    return { sort: res.meta?.sort ?? sort, guides: res.data ?? [] };
  },

  async gridPhotos(page: number, userId?: number): Promise<Paginated<GridPhoto>> {
    return pageOf(await client.get<PaginatedEnvelope<GridPhoto>>(`${base}/photos`, { params: { page, user_id: userId } }));
  },

  async mySaves(page?: number): Promise<Paginated<PlaceListItem>> {
    return pageOf(await client.get<PaginatedEnvelope<PlaceListItem>>(`${API_V1}/my/saves`, { params: { page } }));
  },

  async save(id: number): Promise<{ saved: boolean; saves_count: number }> {
    return (await client.post<ApiEnvelope<{ saved: boolean; saves_count: number }>>(`${base}/${id}/save`)).data;
  },

  async unsave(id: number): Promise<{ saved: boolean; saves_count: number }> {
    return (await client.delete<ApiEnvelope<{ saved: boolean; saves_count: number }>>(`${base}/${id}/save`)).data;
  },

  async report(id: number, reason: PlaceReportReason, details?: string): Promise<{ message: string }> {
    const res = await client.post<ApiEnvelope<null, Record<string, never>, { message: string }>>(`${base}/${id}/report`, { reason, details });
    return { message: res.meta?.message ?? '' };
  },

  async adminListReports(status: PlaceReportStatus | 'all', page?: number): Promise<Paginated<AdminPlaceReport>> {
    return pageOf(await client.get<PaginatedEnvelope<AdminPlaceReport>>(`${API_V1}/admin/place-reports`, { params: { status, page } }));
  },

  async adminResolveReport(id: number, action: 'dismiss' | 'unpublish'): Promise<{ id: number; status: PlaceReportStatus }> {
    return (await client.post<ApiEnvelope<{ id: number; status: PlaceReportStatus }>>(`${API_V1}/admin/place-reports/${id}/resolve`, { action })).data;
  },

  async adminListPlaces(status: 'pending' | 'approved' | 'rejected' | 'all', page?: number): Promise<Paginated<AdminPlace>> {
    return pageOf(await client.get<PaginatedEnvelope<AdminPlace>>(`${API_V1}/admin/places`, { params: { status, page } }));
  },

  async adminApprove(id: number): Promise<{ id: number; status: string }> {
    return (await client.post<ApiEnvelope<{ id: number; status: string }>>(`${API_V1}/admin/places/${id}/approve`)).data;
  },

  async adminReject(id: number, reason: string | null): Promise<{ id: number; status: string }> {
    return (await client.post<ApiEnvelope<{ id: number; status: string }>>(`${API_V1}/admin/places/${id}/reject`, { reason })).data;
  },

  async adminDeletePlace(id: number): Promise<void> {
    await client.delete(`${API_V1}/admin/places/${id}`);
  },

  async adminUpdatePlace(id: number, data: Partial<Pick<AdminPlace, 'name' | 'category' | 'description' | 'lat' | 'lng'>>): Promise<AdminPlace> {
    return (await client.patch<ApiEnvelope<AdminPlace>>(`${API_V1}/admin/places/${id}`, data)).data;
  },

  async adminAddPhoto(placeId: number, file: File): Promise<{ id: number; thumb_url: string; display_url: string; sort: number }> {
    const form = new FormData();
    form.append('photo', file);
    return (await client.post<ApiEnvelope<{ id: number; thumb_url: string; display_url: string; sort: number }>>(`${API_V1}/admin/places/${placeId}/photos`, form)).data;
  },

  async adminDeletePhoto(photoId: number): Promise<void> {
    await client.delete(`${API_V1}/admin/place-photos/${photoId}`);
  },

  async adminRotatePhoto(photoId: number): Promise<{ id: number; thumb_url: string; display_url: string }> {
    return (await client.post<ApiEnvelope<{ id: number; thumb_url: string; display_url: string }>>(`${API_V1}/admin/place-photos/${photoId}/rotate`)).data;
  },

  async adminReplacePhoto(photoId: number, file: File): Promise<{ id: number; thumb_url: string; display_url: string }> {
    const form = new FormData();
    form.append('photo', file);
    return (await client.post<ApiEnvelope<{ id: number; thumb_url: string; display_url: string }>>(`${API_V1}/admin/place-photos/${photoId}/replace`, form)).data;
  },

  async suggestEdit(placeId: number, input: PlaceEditSuggestionInput): Promise<{ id: number; message: string }> {
    const res = await client.post<ApiEnvelope<{ id: number }, Record<string, never>, { message: string }>>(
      `${API_V1}/places/${placeId}/edit-suggestions`,
      input,
    );
    return { id: res.data.id, message: res.meta?.message ?? 'شكراً لمساهمتك، وصل اقتراح التعديل.' };
  },

  async adminListEditSuggestions(
    status: PlaceEditSuggestionStatus | 'all' = 'pending',
    page = 1,
  ): Promise<Paginated<AdminPlaceEditSuggestion>> {
    return pageOf(
      await client.get<PaginatedEnvelope<AdminPlaceEditSuggestion>>(
        `${API_V1}/admin/place-edit-suggestions`,
        { params: { status, page } },
      ),
    );
  },

  async adminApproveEditSuggestion(
    id: number,
    resolutionNote?: string,
  ): Promise<{ suggestion: AdminPlaceEditSuggestion; message: string }> {
    const res = await client.post<
      ApiEnvelope<AdminPlaceEditSuggestion, Record<string, never>, { message: string }>
    >(`${API_V1}/admin/place-edit-suggestions/${id}/approve`, {
      resolution_note: resolutionNote?.trim() || null,
    });
    return { suggestion: res.data, message: res.meta?.message ?? 'تم اعتماد التعديل وتطبيقه.' };
  },

  async adminRejectEditSuggestion(
    id: number,
    resolutionNote?: string,
  ): Promise<{ suggestion: AdminPlaceEditSuggestion; message: string }> {
    const res = await client.post<
      ApiEnvelope<AdminPlaceEditSuggestion, Record<string, never>, { message: string }>
    >(`${API_V1}/admin/place-edit-suggestions/${id}/reject`, {
      resolution_note: resolutionNote?.trim() || null,
    });
    return { suggestion: res.data, message: res.meta?.message ?? 'تم رفض الاقتراح.' };
  },

  async adminAuditPlaces(params?: { kinds?: PlaceAuditKind[]; limit?: number }): Promise<PlaceAuditResult> {
    return (await client.get<ApiEnvelope<PlaceAuditResult>>(`${API_V1}/admin/places/audit`, { params })).data;
  },

  async adminMergePlaces(input: {
    source_id: number;
    target_id: number;
    keep_description?: PlaceMergeKeepDescription;
    dry_run?: boolean;
  }): Promise<PlaceMergeResult> {
    return (await client.post<ApiEnvelope<PlaceMergeResult>>(`${API_V1}/admin/places/merge`, input)).data;
  },

  // Hotels (HalaSyria)
  async hotelMapData(): Promise<HotelFeatureCollection> {
    return client.get(`${API_V1}/hotels/map`);
  },

  async listHotels(params: { city?: string; q?: string; min_stars?: number; max_price?: number; page?: number }): Promise<Paginated<HotelListItem>> {
    return pageOf(await client.get<PaginatedEnvelope<HotelListItem>>(`${API_V1}/hotels`, { params }));
  },

  async getHotel(id: number): Promise<HotelDetail> {
    return (await client.get<ApiEnvelope<HotelDetail>>(`${API_V1}/hotels/${id}`)).data;
  },
};
