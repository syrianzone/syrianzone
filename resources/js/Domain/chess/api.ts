import { api as client, API_V1, pageOf, type ApiEnvelope, type ApiRequestConfig, type PaginatedEnvelope } from '@/Lib/api';
import type { paths } from '@/types/api.generated';
import type {
  ChessGame,
  ChessLeaderboardPage,
  ChessMe,
  ChessPace,
  ChessPlayer,
  ChessPlayerProfile,
  ChessReaction,
  ChessReactionId,
} from './types';

/**
 * The «شطرنج» online resource. Every call returns the unwrapped `data` of the
 * envelope; failures reject with the axios error, for `apiErrorMessage`,
 * `apiErrorStatus` and `apiFieldErrors` at the call site.
 */

export type ChessMeWire = NonNullable<
  paths['/v1/chess/me']['get']['responses'][200]['content']['application/json']['data']
>;
export type ChessGameWire = NonNullable<
  paths['/v1/chess/games/{code}']['get']['responses'][200]['content']['application/json']['data']
>;

const BASE = `${API_V1}/chess`;

const gamePath = (code: string) => `${BASE}/games/${encodeURIComponent(code)}`;

function dataOf<T>(res: ApiEnvelope<T>): T {
  return res.data;
}

/** The in-app path of a game's page (an Inertia page, not an API URL). */
export function chessGamePath(code: string): string {
  return `/games/chess/play/${encodeURIComponent(code)}`;
}

/** The in-app path of a player's public page. */
export function chessPlayerPath(handle: string): string {
  return `/games/chess/players/${encodeURIComponent(handle)}`;
}

export const CHESS_PATH = '/games/chess';
export const CHESS_LOBBY_PATH = '/games/chess?mode=online';
export const CHESS_LEADERBOARD_PATH = '/games/chess/leaderboard';

export const chessApi = {
  me(options?: ApiRequestConfig): Promise<ChessMe> {
    return client.get<ApiEnvelope<ChessMe>>(`${BASE}/me`, options).then(dataOf);
  },

  /** The handle is the account's games handle, shared with «الأربعة تربح». */
  setHandle(handle: string): Promise<ChessPlayer> {
    return client.put<ApiEnvelope<{ player: ChessPlayer }>>(`${BASE}/me`, { handle }).then((res) => res.data.player);
  },

  openGames(options?: ApiRequestConfig): Promise<ChessGame[]> {
    return client.get<ApiEnvelope<ChessGame[]>>(`${BASE}/games`, options).then(dataOf);
  },

  create(pace: Exclude<ChessPace, 'daily'>): Promise<ChessGame> {
    return client.post<ApiEnvelope<ChessGame>>(`${BASE}/games`, { pace, colour: 'random' }).then(dataOf);
  },

  game(code: string, options?: ApiRequestConfig): Promise<ChessGame> {
    return client.get<ApiEnvelope<ChessGame>>(gamePath(code), options).then(dataOf);
  },

  reactions(code: string, signal?: AbortSignal): Promise<ChessReaction[]> {
    return client.get<ApiEnvelope<ChessReaction[]>>(`${gamePath(code)}/reactions`, { signal }).then(dataOf);
  },

  react(code: string, reaction: ChessReactionId): Promise<ChessReaction> {
    return client.post<ApiEnvelope<ChessReaction>>(`${gamePath(code)}/reactions`, { reaction }).then(dataOf);
  },

  join(code: string): Promise<ChessGame> {
    return client.post<ApiEnvelope<ChessGame>>(`${gamePath(code)}/join`).then(dataOf);
  },

  /** `move` in UCI; `ply` is the number of moves the client saw (a stale one is a 409). */
  move(code: string, move: string, ply: number): Promise<ChessGame> {
    return client.post<ApiEnvelope<ChessGame>>(`${gamePath(code)}/moves`, { move, ply }).then(dataOf);
  },

  resign(code: string): Promise<ChessGame> {
    return client.post<ApiEnvelope<ChessGame>>(`${gamePath(code)}/resign`).then(dataOf);
  },

  draw(code: string, action: 'offer' | 'accept' | 'decline'): Promise<ChessGame> {
    return client.post<ApiEnvelope<ChessGame>>(`${gamePath(code)}/draw`, { action }).then(dataOf);
  },

  cancel(code: string): Promise<ChessGame> {
    return client.post<ApiEnvelope<ChessGame>>(`${gamePath(code)}/cancel`).then(dataOf);
  },

  leaderboard(page = 1): Promise<ChessLeaderboardPage> {
    return client
      .get<PaginatedEnvelope<ChessPlayer>>(`${BASE}/leaderboard`, { params: { page } })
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

  player(handle: string): Promise<ChessPlayerProfile> {
    return client.get<ApiEnvelope<ChessPlayerProfile>>(`${BASE}/players/${encodeURIComponent(handle)}`).then(dataOf);
  },
};
