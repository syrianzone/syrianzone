import { api, API_V1, dataOf, type ApiEnvelope } from '@/Lib/api';
import type { FakeNewsStats } from './types';

/**
 * The game's counters, read from `data`. The bare shapes the previous release
 * answers (`{claims, ...}` for the read, `{ok, stats}` for a write) are still
 * accepted for one release: during a deploy either release may answer.
 */
type StatsResponse = ApiEnvelope<FakeNewsStats> | FakeNewsStats;
type MutationResponse = ApiEnvelope<FakeNewsStats> | { ok: boolean; stats: FakeNewsStats };

function statsOfMutation(res: MutationResponse): FakeNewsStats {
  return 'data' in res ? res.data : res.stats;
}

export async function fetchFakeNewsStats(signal?: AbortSignal): Promise<FakeNewsStats> {
  return dataOf(await api.get<StatsResponse>(`${API_V1}/fakenews/stats`, { signal }));
}

/** Counts one answer; resolves with the refreshed counters. */
export async function recordFakeNewsAnswer(claimId: string, answer: boolean): Promise<FakeNewsStats> {
  return statsOfMutation(
    await api.post<MutationResponse>(`${API_V1}/fakenews/answer`, {
      claim_id: claimId,
      answer,
    }),
  );
}

/** Counts one finished round; resolves with the refreshed counters. */
export async function recordFakeNewsResult(score: number): Promise<FakeNewsStats> {
  return statsOfMutation(
    await api.post<MutationResponse>(`${API_V1}/fakenews/result`, {
      score,
    }),
  );
}
