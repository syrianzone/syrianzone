import { api, API_V1, type ApiEnvelope } from '@/Lib/api';
import type { FakeNewsStats } from './types';

export async function fetchFakeNewsStats(signal?: AbortSignal): Promise<FakeNewsStats> {
  return (await api.get<ApiEnvelope<FakeNewsStats>>(`${API_V1}/fakenews/stats`, { signal })).data;
}

/** Counts one answer; resolves with the refreshed counters. */
export async function recordFakeNewsAnswer(claimId: string, answer: boolean): Promise<FakeNewsStats> {
  return (await api.post<ApiEnvelope<FakeNewsStats>>(`${API_V1}/fakenews/answer`, { claim_id: claimId, answer })).data;
}

/** Counts one finished round; resolves with the refreshed counters. */
export async function recordFakeNewsResult(score: number): Promise<FakeNewsStats> {
  return (await api.post<ApiEnvelope<FakeNewsStats>>(`${API_V1}/fakenews/result`, { score })).data;
}
