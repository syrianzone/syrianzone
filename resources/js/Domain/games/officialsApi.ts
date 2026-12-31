import { api, API_V1, type ApiEnvelope } from '@/Lib/api';
import type { paths } from '@/types/api.generated';

export type OfficialsQuizRound = 'positions' | 'governorates' | 'roles' | 'names';
export type OfficialsQuizMode = 'full' | OfficialsQuizRound;

export interface ModeStat {
  runs: number;
  average_percentage: number | null;
}

export interface RoundStat {
  answers: number;
  average_percentage: number | null;
}

export interface OfficialsQuizStats {
  modes: Record<OfficialsQuizMode, ModeStat>;
  rounds: Record<OfficialsQuizRound, RoundStat>;
}

export type OfficialsQuizStatsResponse = NonNullable<
  paths['/v1/games/officials/stats']['get']['responses'][200]['content']['application/json']['data']
>;

export async function fetchOfficialsQuizStats(signal?: AbortSignal): Promise<OfficialsQuizStats> {
  return (
    await api.get<ApiEnvelope<OfficialsQuizStatsResponse>>(`${API_V1}/games/officials/stats`, {
      signal,
    })
  ).data as OfficialsQuizStats;
}

/** Counts one answered question (mode × round × official); resolves with the refreshed counters. */
export async function recordOfficialsQuizAnswer(payload: {
  mode: OfficialsQuizMode;
  round: OfficialsQuizRound;
  official_id: string;
  correct: boolean;
}): Promise<OfficialsQuizStats> {
  return (
    await api.post<ApiEnvelope<OfficialsQuizStatsResponse>>(
      `${API_V1}/games/officials/answer`,
      payload,
    )
  ).data as OfficialsQuizStats;
}

/** Counts one finished run for a mode; resolves with the refreshed counters. */
export async function recordOfficialsQuizResult(payload: {
  mode: OfficialsQuizMode;
  correct: number;
  total: number;
}): Promise<OfficialsQuizStats> {
  return (
    await api.post<ApiEnvelope<OfficialsQuizStatsResponse>>(
      `${API_V1}/games/officials/result`,
      payload,
    )
  ).data as OfficialsQuizStats;
}
