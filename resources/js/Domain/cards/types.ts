// Online tables («طرنيب», «تركس», «لودو», «برسيس»): the shapes /api/v1/cards/{game} returns and the
// Inertia pages receive (App\Services\Cards\CardPresenter). Hand-written from
// the shared contract; the generated OpenAPI types describe the same responses.
// Cards are ids: suit then rank, ace low (`S1` the ace of spades, `H13` the king
// of hearts), the ids of Domain/games/cards.ts.

import type { Suit } from '@/Domain/games/cards';

export type CardGameSlug = 'tarneeb' | 'trix' | 'ludo' | 'barsis';
export type RaceGameSlug = Extract<CardGameSlug, 'ludo' | 'barsis'>;

// The race games' views are their whole public state: the state the rules in
// Pages/Games/_lib/{ludo,barsis}.ts work on, and the PHP ports keep.

export interface LudoEvent {
  seat: number;
  roll: number;
  /** The piece moved (seat * 4 + index), or null when the roll had no move. */
  piece: number | null;
  from: number | null;
  to: number | null;
  /** Pieces sent back to base, as seat * 4 + index. */
  captured: number[];
}

export interface LudoView {
  players: number;
  /** Positions per seat, four each: -1 in base, 0..50 track, 51..55 home column, 56 home. */
  pieces: number[][];
  turn: number;
  phase: 'roll' | 'move' | 'over';
  /** The die waiting to be moved, in the move phase. */
  roll: number | null;
  /** Sixes rolled in a row by the seat on turn; the third loses the turn. */
  sixes: number;
  winner: number | null;
  last: LudoEvent | null;
}

export interface BarsisEvent {
  seat: number;
  /** A throw: mouths up per throw, in order. */
  ups?: number[];
  /** A move: the piece (seat * 4 + index), the pool value used, and any captures. */
  piece?: number;
  value?: number;
  from?: number;
  to?: number;
  captured?: number[];
}

export interface BarsisView {
  players: number;
  /** Positions per seat, four each: -1 off the board, 0..82 on the way, 83 the kitchen. */
  pieces: number[][];
  turn: number;
  phase: 'roll' | 'move' | 'over';
  /** This turn's throws (mouths up), kept for the display. */
  throws: number[];
  /** Values still to move this turn; 1 is the خال. */
  pool: number[];
  /** The winning side (units() order), once over. */
  winner: number | null;
  last: BarsisEvent | null;
}
export type CardTableStatus = 'waiting' | 'active' | 'finished' | 'cancelled';
export type CardEndReason = 'complete' | 'abandoned' | 'expired' | 'cancelled' | null;
export type TrixContractId = 'queens' | 'diamonds' | 'tricks' | 'kingOfHearts' | 'trix';

export interface CardPlayerRef {
  handle: string;
  rating: number;
}

/** A profile or leaderboard row. */
export interface CardPlayer extends CardPlayerRef {
  wins: number;
  losses: number;
  draws: number;
  games: number;
  /** Null until the player has a rated game. */
  rank: number | null;
}

export interface CardSeat {
  seat: number;
  /** The account in the seat; null for an empty seat (the computer once started). */
  player: CardPlayerRef | null;
  bot: boolean;
  /** The player ran out of time and the computer plays for them. */
  away: boolean;
}

export interface CardPlay {
  seat: number;
  card: string;
}

export interface CardTrick {
  plays: CardPlay[];
  winner: number;
}

/** A piece the viewer may move: seat * 4 + piece, and (Barsis) which thrown value. */
export interface RaceMove {
  piece: number;
  index: number;
  from: number;
  to: number;
  value?: number;
}

export interface CardLegal {
  cards: string[];
  /** تركس: the cards the viewer may double before the first card is led. */
  doubles: string[];
  bids: number[];
  contracts: TrixContractId[];
  pass: boolean;
  trump: boolean;
  /** Race games: the viewer rolls (the server draws the dice). */
  roll: boolean;
  moves: RaceMove[];
}

export interface TarneebView {
  match: { round: number; dealer: number; scores: [number, number]; winner: number | null; target: number };
  round: {
    dealer: number;
    phase: 'bidding' | 'trump' | 'playing' | 'complete';
    trump: Suit | null;
    declarer: number | null;
    turn: number | null;
    high_bid: number | null;
    high_seat: number | null;
    actions: ({ seat: number; value: number } | { seat: number; pass: true })[];
    trick: CardPlay[];
    last_trick: CardTrick | null;
    tricks: [number, number];
    hand_sizes: number[];
  };
  last_round: {
    dealer: number;
    declarer: number | null;
    bid: number | null;
    trump: Suit | null;
    tricks: [number, number];
    points: [number, number];
    redeal: boolean;
  } | null;
}

export interface TrixView {
  teams: boolean;
  kingdom: number;
  king: number;
  scores: number[];
  remaining: TrixContractId[];
  /** The king is looking at the dealt hand and naming a contract. */
  choosing: boolean;
  history: { contract: TrixContractId; king: number; points: number[] }[];
  deal: {
    contract: TrixContractId;
    phase: 'doubling' | 'playing' | 'complete';
    turn: number;
    trick: CardPlay[];
    last_trick: CardTrick | null;
    /** Tricks taken this deal, per seat. */
    taken: number[];
    /** The doubled cards, whose they are and whether that seat still holds them; empty until everyone has said. */
    doubled: (CardPlay & { held: boolean })[];
    /** The التركس layout: the powers laid per suit (ace 14), in play order. */
    laid: Partial<Record<Suit, number[]>>;
    out: number[];
    /** What the deal has brought each seat so far; null while التركس still runs. */
    points: number[] | null;
  } | null;
  hand_sizes: number[];
  last_deal: { contract: TrixContractId; king: number; points: number[] } | null;
}

/** A table in a list: seats and the result, no cards. */
export interface CardTableSummary {
  code: string;
  game: CardGameSlug;
  status: CardTableStatus;
  /** Partnerships: always in tarneeb, by choice in trix, with four players in barsis. */
  teams: boolean;
  creator_seat: number | null;
  seats: CardSeat[];
  rated: boolean;
  /** Points per scoring unit (teams, or seats in solo trix) and the winning unit. */
  result: { totals: number[]; winner: number | null } | null;
  /** Rating change per seat (null for the computer). */
  rating_changes: (number | null)[] | null;
  end_reason: CardEndReason;
  /** When a waiting table lapses. */
  expires_at: string | null;
  created_at: string;
  updated_at: string;
  version: number;
}

/** One table as its viewer may see it. */
export interface CardTable extends CardTableSummary {
  /** Actions applied so far; an action sends the step it saw. */
  step: number;
  my_seat: number | null;
  /** The viewer's own cards, or null for a spectator. */
  hand: string[] | null;
  legal: CardLegal | null;
  state: TarneebView | TrixView | LudoView | BarsisView | null;
  turn: number | null;
  /** When the player on turn runs out of time (null on the computer's turn). */
  deadline_at: string | null;
  /** When the table acts by itself next. */
  next_at: string | null;
  server_now: string;
}

export interface CardMe {
  player: CardPlayer | null;
  tables: CardTableSummary[];
}

export interface CardPlayerProfile {
  player: CardPlayer;
  recent: CardTableSummary[];
}

export interface CardLeaderboardPage {
  players: CardPlayer[];
  page: number;
  perPage: number;
  total: number;
}

export type CardAction =
  | { type: 'bid'; value: number }
  | { type: 'pass' }
  | { type: 'trump'; suit: Suit }
  | { type: 'play'; card: string }
  | { type: 'contract'; contract: TrixContractId }
  | { type: 'double'; cards: string[] }
  | { type: 'roll' }
  | { type: 'move'; piece: number; index?: number };

/** What the table's channel carries: the version only, never cards. */
export interface CardStateBroadcast {
  code: string;
  version: number;
}
