import { api, API_V1, type ApiEnvelope } from '@/Lib/api';
import type { AmanStats } from './types';

export async function fetchAmanStats(signal?: AbortSignal): Promise<AmanStats> {
  return (await api.get<ApiEnvelope<AmanStats>>(`${API_V1}/aman/stats`, { signal })).data;
}

/** Records one reel or simulator item outcome; resolves with refreshed counters. */
export async function recordAmanAnswer(
  itemId: string,
  outcome: 'safe' | 'trapped',
): Promise<AmanStats> {
  return (
    await api.post<ApiEnvelope<AmanStats>>(`${API_V1}/aman/answer`, {
      item_id: itemId,
      outcome,
    })
  ).data;
}

/** Records one completed simulator run score; resolves with refreshed counters. */
export async function recordAmanResult(score: number): Promise<AmanStats> {
  return (await api.post<ApiEnvelope<AmanStats>>(`${API_V1}/aman/result`, { score })).data;
}
