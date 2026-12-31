// «الأربعة تربح» online: the shapes /api/v1/arbaa returns and the Inertia pages
// receive. Hand-written from the shared contract; the generated OpenAPI types
// (types/api.generated.ts) describe the same responses.

export type ArbaaPace = 'live' | 'daily';
export type ArbaaStatus = 'waiting' | 'active' | 'finished' | 'cancelled';
export type ArbaaEndReason = 'line' | 'draw' | 'resign' | 'timeout' | 'aborted' | 'expired' | 'cancelled' | null;

export interface ArbaaPlayerRef {
  handle: string;
  rating: number;
}

/** A profile or leaderboard row. */
export interface ArbaaPlayer {
  handle: string;
  rating: number;
  wins: number;
  losses: number;
  draws: number;
  games: number;
  /** Null until the player has a rated game. */
  rank: number | null;
}

export interface ArbaaGame {
  /** 8 chars [a-z0-9], the public id used in URLs. */
  code: string;
  status: ArbaaStatus;
  pace: ArbaaPace;
  turn_seconds: number;
  /** '' .. 42 digits '1'-'7', the same encoding as the offline `?m=` link. */
  moves: string;
  /** Side to move (only meaningful while active). */
  turn: 1 | 2;
  /** `one` is the creator and moves first. */
  players: { one: ArbaaPlayerRef | null; two: ArbaaPlayerRef | null };
  winner: 1 | 2 | null;
  end_reason: ArbaaEndReason;
  /** Cell indexes, [] when none. */
  winning_line: number[];
  rated: boolean;
  /** Set on a rated finish. */
  rating_change: { one: number; two: number } | null;
  /** ISO 8601; null unless active (or the waiting expiry while waiting). */
  turn_deadline_at: string | null;
  created_at: string;
  updated_at: string;
  /** Increments on every change; clients drop older versions. */
  version: number;
}

/** GET /me: the signed-in player's profile (null before a handle) and live games. */
export interface ArbaaMe {
  player: ArbaaPlayer | null;
  games: ArbaaGame[];
}

/** GET /players/{handle} and the player page props. */
export interface ArbaaPlayerProfile {
  player: ArbaaPlayer;
  recent: ArbaaGame[];
}

export interface ArbaaLeaderboardPage {
  players: ArbaaPlayer[];
  page: number;
  perPage: number;
  total: number;
}

/** The `arbaa.state` broadcast on the public `arbaa.game.{code}` channel. */
export interface ArbaaStateBroadcast {
  game: ArbaaGame;
}
