import { api as client, API_V1, pageOf, type ApiEnvelope, type ApiRequestConfig, type PaginatedEnvelope } from '@/Lib/api';
import type { paths } from '@/types/api.generated';
import type {
  CardAction,
  CardGameSlug,
  CardLeaderboardPage,
  CardMe,
  CardPlayer,
  CardPlayerProfile,
  CardTable,
  CardTableSummary,
} from './types';

/**
 * The online table resource («طرنيب», «تركس», «لودو» and «برسيس»). Every call returns the
 * unwrapped `data` of the envelope; failures reject with the axios error, for
 * `apiErrorMessage` and `apiErrorStatus` at the call site.
 */

export type CardMeWire = NonNullable<
  paths['/v1/cards/{game}/me']['get']['responses'][200]['content']['application/json']['data']
>;
export type CardTableWire = NonNullable<
  paths['/v1/cards/{game}/tables/{code}']['get']['responses'][200]['content']['application/json']['data']
>;

const base = (game: CardGameSlug) => `${API_V1}/cards/${game}`;
const tablePath = (game: CardGameSlug, code: string) => `${base(game)}/tables/${encodeURIComponent(code)}`;

function dataOf<T>(res: ApiEnvelope<T>): T {
  return res.data;
}

/** The in-app path of a table's page. */
export function cardTablePath(game: CardGameSlug, code: string): string {
  return `/games/${game}/play/${encodeURIComponent(code)}`;
}

export function cardPlayerPath(game: CardGameSlug, handle: string): string {
  return `/games/${game}/players/${encodeURIComponent(handle)}`;
}

export const cardLobbyPath = (game: CardGameSlug) => `/games/${game}?mode=online`;
export const cardLeaderboardPath = (game: CardGameSlug) => `/games/${game}/leaderboard`;

export function cardsApi(game: CardGameSlug) {
  return {
    me(options?: ApiRequestConfig): Promise<CardMe> {
      return client.get<ApiEnvelope<CardMe>>(`${base(game)}/me`, options).then(dataOf);
    },

    /** The handle is the account's games handle, shared with every online game. */
    setHandle(handle: string): Promise<CardPlayer> {
      return client.put<ApiEnvelope<{ player: CardPlayer }>>(`${base(game)}/me`, { handle }).then((res) => res.data.player);
    },

    openTables(options?: ApiRequestConfig): Promise<CardTableSummary[]> {
      return client.get<ApiEnvelope<CardTableSummary[]>>(`${base(game)}/tables`, options).then(dataOf);
    },

    create(body: { seat?: number; teams?: boolean; players?: number }): Promise<CardTable> {
      return client.post<ApiEnvelope<CardTable>>(`${base(game)}/tables`, body).then(dataOf);
    },

    table(code: string, options?: ApiRequestConfig): Promise<CardTable> {
      return client.get<ApiEnvelope<CardTable>>(tablePath(game, code), options).then(dataOf);
    },

    join(code: string, seat?: number): Promise<CardTable> {
      return client.post<ApiEnvelope<CardTable>>(`${tablePath(game, code)}/join`, seat === undefined ? {} : { seat }).then(dataOf);
    },

    leave(code: string): Promise<CardTable> {
      return client.post<ApiEnvelope<CardTable>>(`${tablePath(game, code)}/leave`).then(dataOf);
    },

    start(code: string): Promise<CardTable> {
      return client.post<ApiEnvelope<CardTable>>(`${tablePath(game, code)}/start`).then(dataOf);
    },

    /** `step` is the number of steps the client saw; a stale one is a 409. */
    act(code: string, step: number, action: CardAction): Promise<CardTable> {
      return client.post<ApiEnvelope<CardTable>>(`${tablePath(game, code)}/actions`, { step, ...action }).then(dataOf);
    },

    reclaim(code: string): Promise<CardTable> {
      return client.post<ApiEnvelope<CardTable>>(`${tablePath(game, code)}/reclaim`).then(dataOf);
    },

    cancel(code: string): Promise<CardTable> {
      return client.post<ApiEnvelope<CardTable>>(`${tablePath(game, code)}/cancel`).then(dataOf);
    },

    leaderboard(page = 1): Promise<CardLeaderboardPage> {
      return client
        .get<PaginatedEnvelope<CardPlayer>>(`${base(game)}/leaderboard`, { params: { page } })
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

    player(handle: string): Promise<CardPlayerProfile> {
      return client.get<ApiEnvelope<CardPlayerProfile>>(`${base(game)}/players/${encodeURIComponent(handle)}`).then(dataOf);
    },
  };
}
