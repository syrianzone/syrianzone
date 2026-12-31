import { useQuery } from '@tanstack/react-query';
import { api, API_V1, type ApiEnvelope } from '@/Lib/api';
import type { paths } from '@/types/api.generated';

/**
 * The atlas's live layer, `GET /api/v1/atlas/environment`: the weather and
 * air quality now at the 14 governorate capitals, or at one district's centre.
 * Everything else the page shows comes with it as its Inertia prop.
 */
export type AtlasEnvironment = NonNullable<paths['/v1/atlas/environment']['get']['responses'][200]['content']['application/json']['data']>;
export type AtlasLiveUnit = AtlasEnvironment['units'][string];
export type AtlasLiveSource = AtlasEnvironment['sources'][number];

export const ATLAS_URL = `${API_V1}/atlas`;

export async function fetchEnvironment(unit: string | null, signal?: AbortSignal): Promise<AtlasEnvironment> {
  const response = await api.get<ApiEnvelope<AtlasEnvironment>>(`${ATLAS_URL}/environment`, {
    params: unit === null ? undefined : { unit },
    signal,
  });
  return response.data;
}

/** The server caches a reading 10 minutes; the page asks again no sooner. */
const LIVE_STALE_MS = 10 * 60 * 1000;

/**
 * The live readings of the governorates (`unit` null, or a `gov:` id) or of
 * one district. Asked only once something shows them (`enabled`), and asked
 * once: a failure is shown inside the strip that wanted it, never as a toast.
 */
export function useAtlasEnvironment(unit: string | null, enabled: boolean) {
  const scope = unit === null || unit.startsWith('gov:') ? null : unit;
  return useQuery<AtlasEnvironment>({
    queryKey: ['atlas', 'environment', scope ?? 'governorates'],
    queryFn: ({ signal }) => fetchEnvironment(scope, signal),
    enabled,
    staleTime: LIVE_STALE_MS,
    retry: 1,
  });
}

/**
 * One unit's DTM figures in every round from round 2,
 * `GET /api/v1/atlas/units/{unit}/history`, for the card's chart.
 */
export type AtlasUnitHistory = NonNullable<paths['/v1/atlas/units/{unit}/history']['get']['responses'][200]['content']['application/json']['data']>;
export type AtlasRelease = AtlasUnitHistory['releases'][number];

export async function fetchUnitHistory(unit: string, signal?: AbortSignal): Promise<AtlasUnitHistory> {
  const response = await api.get<ApiEnvelope<AtlasUnitHistory>>(`${ATLAS_URL}/units/${unit}/history`, { signal });
  return response.data;
}

/** A unit's rounds change only with an import: asked once per unit and kept for the visit. */
export function useUnitHistory(unit: string) {
  return useQuery<AtlasUnitHistory>({
    queryKey: ['atlas', 'history', unit],
    queryFn: ({ signal }) => fetchUnitHistory(unit, signal),
    staleTime: Infinity,
    retry: 1,
  });
}
