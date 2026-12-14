import { api as client, API_V1, type ApiEnvelope, type ApiRequestConfig } from '@/Lib/api';
import type {
  ChessColourChoice,
  ChessGame,
  ChessLeaderboardPage,
  ChessMe,
  ChessPace,
  ChessPlayer,
  ChessPlayerProfile,
} from './types';

/**
 * The «شطرنج» online resource. Every call returns the unwrapped `data` of the
 * envelope; failures reject with the axios error, for `apiErrorMessage`,
 * `apiErrorStatus` and `apiFieldErrors` at the call site.
 */

const BASE = `${API_V1}/chess`;

const gamePath = (code: string) => `${BASE}/games/${encodeURIComponent(code)}`;

function dataOf<T>(res: ApiEnvelope<T>): T {
  return res.data;
}

/** The in-app path of a game's page (an Inertia page, not an API URL). */
export function chessGamePath(code: string, path = CHESS_PATH): string {
  return `${path}/play/${encodeURIComponent(code)}`;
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

  create(pace: ChessPace, colour: ChessColourChoice): Promise<ChessGame> {
    return client.post<ApiEnvelope<ChessGame>>(`${BASE}/games`, { pace, colour }).then(dataOf);
  },

  game(code: string, options?: ApiRequestConfig): Promise<ChessGame> {
    return client.get<ApiEnvelope<ChessGame>>(gamePath(code), options).then(dataOf);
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
      .get<ApiEnvelope<ChessPlayer[], Record<string, never>, { page?: number; per_page?: number; total?: number }>>(
        `${BASE}/leaderboard`,
        { params: { page } },
      )
      .then((res) => ({
        players: res.data,
        page: res.meta?.page ?? page,
        perPage: res.meta?.per_page ?? 50,
        total: res.meta?.total ?? res.data.length,
      }));
  },

  player(handle: string): Promise<ChessPlayerProfile> {
    return client.get<ApiEnvelope<ChessPlayerProfile>>(`${BASE}/players/${encodeURIComponent(handle)}`).then(dataOf);
  },
};
