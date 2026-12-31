// «شطرنج» online: the shapes /api/v1/chess returns and the Inertia pages
// receive. Hand-written from the shared contract; the generated OpenAPI types
// (types/api.generated.ts) describe the same responses.

export type ChessPace = 'blitz' | 'rapid' | 'daily';
export type ChessSide = 'w' | 'b';
export type ChessStatus = 'waiting' | 'active' | 'finished' | 'cancelled';
export type ChessEndReason =
  | 'checkmate'
  | 'stalemate'
  | 'insufficient'
  | 'threefold'
  | 'fifty'
  | 'move_limit'
  | 'agreement'
  | 'resign'
  | 'timeout'
  | 'timeout_insufficient'
  | 'aborted'
  | 'expired'
  | 'cancelled'
  | null;

export interface ChessPlayerRef {
  handle: string;
  rating: number;
}

export type ChessReactionId = 'good_luck' | 'nice' | 'wow' | 'thinking' | 'gg' | 'thanks';

/** Reactions expire and are never part of the public game state. */
export interface ChessReaction {
  id: string;
  side: ChessSide;
  reaction: ChessReactionId;
  expires_at: string;
}

/** A profile or leaderboard row. */
export interface ChessPlayer {
  handle: string;
  rating: number;
  wins: number;
  losses: number;
  draws: number;
  games: number;
  /** Null until the player has a rated game. */
  rank: number | null;
}

export interface ChessGame {
  /** 8 chars [a-z0-9], the public id used in URLs. */
  code: string;
  status: ChessStatus;
  pace: ChessPace;
  initial_seconds: number;
  increment_seconds: number;
  /** The whole game in UCI (`e2e4`, `e7e8q`) from the initial position. */
  moves: string[];
  /** The position the moves reach. */
  fen: string;
  /** The side to move. */
  turn: ChessSide;
  players: { white: ChessPlayerRef | null; black: ChessPlayerRef | null };
  /** The seat the creator took (who may cancel a waiting game). */
  creator: ChessSide;
  winner: ChessSide | null;
  end_reason: ChessEndReason;
  /** The side whose draw offer stands, or null. */
  draw_offer: ChessSide | null;
  /** Each side's bank (ms) when the current turn began, and which one is running. */
  clock: { white_ms: number; black_ms: number; running: ChessSide | null };
  /** ISO 8601 with ms: when the side to move runs out of time (or the invite expires). */
  turn_deadline_at: string | null;
  rated: boolean;
  rating_change: { white: number; black: number } | null;
  created_at: string;
  updated_at: string;
  /** The server's clock when this was answered, to correct the client's. */
  server_now: string;
  /** Increments on every change; clients drop older versions. */
  version: number;
}

/** GET /me: the signed-in player (null before a handle) and live games. */
export interface ChessMe {
  player: ChessPlayer | null;
  games: ChessGame[];
}

/** GET /players/{handle} and the player page props. */
export interface ChessPlayerProfile {
  player: ChessPlayer;
  recent: ChessGame[];
}

export interface ChessLeaderboardPage {
  players: ChessPlayer[];
  page: number;
  perPage: number;
  total: number;
}

/** The `chess.state` broadcast on the public `chess.game.{code}` channel. */
export interface ChessStateBroadcast {
  game: ChessGame;
}
