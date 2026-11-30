import { api as client, API_V1, listOf, type ApiEnvelope } from '@/Lib/api';
import type { TransitCity } from './types';

/**
 * Transit actions that more than one surface performs: the dashboard moderates
 * route drafts and withdraws studio submissions, the transit admin does the
 * same from its own screen, and the shell lists the cities. The page-level
 * transit client builds on these.
 */

export interface RouteDraftDecision {
  route?: { id: string; city_id: string };
}

/** `GET /api/v1/transit/cities`: the live city list with the published-route counts. */
export async function transitCities(signal?: AbortSignal): Promise<TransitCity[]> {
  // listOf: the service worker can serve a cached bare array (see listOf).
  return listOf(await client.get<TransitCity[] | ApiEnvelope<TransitCity[]>>(`${API_V1}/transit/cities`, { signal }));
}

export const transitAdminApi = {
  // `data` is the published route.
  async approveDraft(id: number, colorIndex?: number): Promise<RouteDraftDecision> {
    const res = await client.post<ApiEnvelope<RouteDraftDecision['route']>>(`${API_V1}/admin/route-drafts/${id}/approve`, { color_index: colorIndex });
    return { route: res.data };
  },

  // A rejection returns no record (`data: null`).
  async rejectDraft(id: number, reason: string | null): Promise<RouteDraftDecision> {
    await client.post(`${API_V1}/admin/route-drafts/${id}/reject`, { reason });
    return {};
  },

  deleteStudioRoute(id: number): Promise<unknown> {
    return client.delete(`${API_V1}/transit/studio/routes/${id}`);
  },
};
