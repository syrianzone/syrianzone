import { api as client, API_V1, type ApiEnvelope } from '@/Lib/api';
import type { paths } from '@/types/api.generated';
import type { TransitCity } from './types';

export type TransitCityWire = NonNullable<
  paths['/v1/transit/cities']['get']['responses'][200]['content']['application/json']['data']
>[number];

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
  return (await client.get<ApiEnvelope<TransitCityWire[]>>(`${API_V1}/transit/cities`, { signal })).data as TransitCity[];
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
