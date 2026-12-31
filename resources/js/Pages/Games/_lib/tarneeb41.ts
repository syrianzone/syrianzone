// طرنيب 41, the game as Syrian tables play it: the same deal and the same
// thirteen tricks as tarneeb, but nobody wins an auction. The last card dealt is
// turned up and the other suit of its colour is the trump, every player says once
// how many tricks they will take themselves, and each keeps a score of their own;
// a pair wins together.
//
// A round is a `TarneebRound` whose auction only collects the four bids, so the
// table, the follow-suit rule and `playCard` are tarneeb's own.

import type { Suit } from '@/Domain/games/cards';
import { currentSeat } from './cardGames/bidding';
import { nextSeat, type Seat } from './cardGames/trick';
import { DEFAULT_TARNEEB, TARNEEB_HAND, TARNEEB_PLAYERS, TARNEEB_TEAMS, createRound, legalBids, type TarneebRound } from './tarneeb';

export const TARGET_41 = 41;
/** From this bid on, a bid counts twice, won or lost. */
export const DOUBLE_FROM = 5;
/** The other suit of the same colour. */
const TWIN: Record<Suit, Suit> = { S: 'C', C: 'S', H: 'D', D: 'H' };
const OPTIONS_41 = { ...DEFAULT_TARNEEB, target: TARGET_41, minBid: 3 };

export function createRound41(dealer: Seat = 0, random: () => number = Math.random): TarneebRound {
  const round = createRound(OPTIONS_41, dealer, random);
  const flipped = round.hands[dealer][TARNEEB_HAND - 1];
  return { ...round, flipped, trump: TWIN[flipped.suit] };
}

/** What a seat said it would take, or null before it spoke. */
export function bidOf(round: TarneebRound, seat: Seat): number | null {
  const said = round.auction.actions.find((action) => action.seat === seat);
  return said && 'value' in said ? said.value : null;
}

/** Tricks a seat has taken so far. */
export function tricksOf(round: TarneebRound, seat: Seat): number {
  return round.history.filter((trick) => trick.winner === seat).length;
}

/** The seat on turn says its number. After the fourth, whoever spoke first leads. */
export function bid41(round: TarneebRound, seat: Seat, value: number): TarneebRound {
  if (round.phase !== 'bidding' || seat !== round.turn) throw new Error(`seat ${seat} is not bidding`);
  if (!legalBids(round).includes(value)) throw new Error(`illegal bid ${value}`);
  const { auction } = round;
  const actions = [...auction.actions, { seat, value }];
  if (actions.length === TARNEEB_PLAYERS) {
    return { ...round, auction: { ...auction, actions, complete: true }, phase: 'playing', turn: auction.options.order[0] };
  }
  const next = { ...auction, actions, turn: auction.turn + 1 };
  return { ...round, auction: next, turn: currentSeat(next) };
}

export const bidValue = (bid: number): number => (bid >= DOUBLE_FROM ? bid * 2 : bid);

/** What a finished round brought each seat: its bid, or minus its bid. Tricks over the bid bring nothing. */
export function score41(round: TarneebRound): number[] {
  if (round.phase !== 'complete') throw new Error('the round is not over');
  return round.hands.map((_, seat) => {
    const bid = bidOf(round, seat) ?? 0;
    return tricksOf(round, seat) >= bid ? bidValue(bid) : -bidValue(bid);
  });
}

export interface Match41 {
  /** Rounds played so far. */
  round: number;
  dealer: Seat;
  /** One score per seat. */
  scores: number[];
  /** The winning pair, an index into `TARNEEB_TEAMS`, or null while the match is live. */
  winner: number | null;
}

export const createMatch41 = (): Match41 => ({ round: 0, dealer: 0, scores: [0, 0, 0, 0], winner: null });

/** A pair is home when one partner has the target and the other is above zero; the higher pair, when both are. */
function winningPair(scores: number[]): number | null {
  const pairs = TARNEEB_TEAMS.map((seats) => seats.map((seat) => scores[seat]));
  const home = pairs.map((pair) => Math.max(...pair) >= TARGET_41 && Math.min(...pair) > 0);
  const [first, second] = pairs.map((pair) => pair[0] + pair[1]);
  if (home[0] && home[1]) return first === second ? null : first > second ? 0 : 1;
  return home[0] ? 0 : home[1] ? 1 : null;
}

export function applyRound41(match: Match41, points: number[]): Match41 {
  const scores = match.scores.map((score, seat) => score + points[seat]);
  return { round: match.round + 1, dealer: nextSeat(match.dealer, TARNEEB_PLAYERS), scores, winner: winningPair(scores) };
}
