import { api as client, API_V1, pageOf, type ApiEnvelope, type ApiRequestConfig, type PaginatedEnvelope } from '@/Lib/api';
import type { paths } from '@/types/api.generated';
import type {
  ArbaaGame,
  ArbaaLeaderboardPage,
  ArbaaMe,
  ArbaaPace,
  ArbaaPlayer,
  ArbaaPlayerProfile,
} from './types';

/**
 * The «الأربعة تربح» online resource. Every call returns the unwrapped `data`
 * of the envelope; failures reject with the axios error, for `apiErrorMessage`,
 * `apiErrorStatus` and `apiFieldErrors` at the call site.
 */

export type ArbaaMeWire = NonNullable<
  paths['/v1/arbaa/me']['get']['responses'][200]['content']['application/json']['data']
>;
export type ArbaaGameWire = NonNullable<
  paths['/v1/arbaa/games/{code}']['get']['responses'][200]['content']['application/json']['data']
>;

const BASE = `${API_V1}/arbaa`;

const gamePath = (code: string) => `${BASE}/games/${encodeURIComponent(code)}`;

function dataOf<T>(res: ApiEnvelope<T>): T {
  return res.data;
}

/** The in-app path of a game's page (an Inertia page, not an API URL). */
export function arbaaGamePath(code: string): string {
  return `/games/arbaa/play/${encodeURIComponent(code)}`;
}

/** The in-app path of a player's public page. */
export function arbaaPlayerPath(handle: string): string {
  return `/games/arbaa/players/${encodeURIComponent(handle)}`;
}

export const ARBAA_LOBBY_PATH = '/games/arbaa?mode=online';
export const ARBAA_LEADERBOARD_PATH = '/games/arbaa/leaderboard';

export const arbaaApi = {
  me(options?: ApiRequestConfig): Promise<ArbaaMe> {
    return client.get<ApiEnvelope<ArbaaMe>>(`${BASE}/me`, options).then(dataOf);
  },

  setHandle(handle: string): Promise<ArbaaPlayer> {
    return client.put<ApiEnvelope<{ player: ArbaaPlayer }>>(`${BASE}/me`, { handle }).then((res) => res.data.player);
  },

  openGames(options?: ApiRequestConfig): Promise<ArbaaGame[]> {
    return client.get<ApiEnvelope<ArbaaGame[]>>(`${BASE}/games`, options).then(dataOf);
  },

  create(pace: ArbaaPace): Promise<ArbaaGame> {
    return client.post<ApiEnvelope<ArbaaGame>>(`${BASE}/games`, { pace }).then(dataOf);
  },

  game(code: string, options?: ApiRequestConfig): Promise<ArbaaGame> {
    return client.get<ApiEnvelope<ArbaaGame>>(gamePath(code), options).then(dataOf);
  },

  join(code: string): Promise<ArbaaGame> {
    return client.post<ApiEnvelope<ArbaaGame>>(`${gamePath(code)}/join`).then(dataOf);
  },

  /** `ply` is the number of moves the client saw; a stale one is a 409. */
  move(code: string, column: number, ply: number): Promise<ArbaaGame> {
    return client.post<ApiEnvelope<ArbaaGame>>(`${gamePath(code)}/moves`, { column, ply }).then(dataOf);
  },

  resign(code: string): Promise<ArbaaGame> {
    return client.post<ApiEnvelope<ArbaaGame>>(`${gamePath(code)}/resign`).then(dataOf);
  },

  cancel(code: string): Promise<ArbaaGame> {
    return client.post<ApiEnvelope<ArbaaGame>>(`${gamePath(code)}/cancel`).then(dataOf);
  },

  leaderboard(page = 1): Promise<ArbaaLeaderboardPage> {
    return client
      .get<PaginatedEnvelope<ArbaaPlayer>>(`${BASE}/leaderboard`, { params: { page } })
      .then((res) => {
        const paged = pageOf(res);
        return {
          players: paged.data,
          page: paged.current_page,
          perPage: paged.per_page,
          total: paged.total,
        };
      });
  },

  player(handle: string): Promise<ArbaaPlayerProfile> {
    return client.get<ApiEnvelope<ArbaaPlayerProfile>>(`${BASE}/players/${encodeURIComponent(handle)}`).then(dataOf);
  },
};
