import type { Card, Suit } from '@/Domain/games/cards';
import { power } from './cardGames/hand';
import type { TarneebRound } from './tarneeb';
import { teamOf } from './tarneeb';
import { DOUBLE_FROM, bidOf, tricksOf } from './tarneeb41';
import type { Contract, TrixGame } from './trix';
import type { Talk } from './voices';

interface FinishedTrick {
  plays: { seat: number; card: Card }[];
  winner: number;
}

/** Seat 0 is the reader; the computer has the others. */
const HUMAN = 0;
const PARTNER = 2;
const isAi = (seat: number): boolean => seat !== HUMAN;

/** A bid that makes the table look up: of a pair's tricks, and in 41 of one player's. */
export const BOLD = 10;
export const BOLD_41 = 6;
/** The last thing in a list that has grown since `before`. */
const grown = <T,>(before: readonly T[] | undefined, now: readonly T[]): T | undefined =>
  now.length > (before?.length ?? 0) ? now.at(-1) : undefined;

/** What there is to say about a tarneeb trick: a king or an ace lost to a trump, or taken by one. */
export function trickTalk({ plays, winner }: FinishedTrick, trump: Suit | null): Talk[] {
  const lead = plays[0].card.suit;
  const winning = plays.find((play) => play.seat === winner)?.card;
  if (!winning || lead === trump || winning.suit !== trump) return [];
  const best = plays.filter((play) => play.card.suit === lead).toSorted((a, b) => power(b.card) - power(a.card))[0];
  const lost = power(best.card) >= 13 && best.seat % 2 !== winner % 2;
  const talks: Talk[] = [];
  if (lost && isAi(best.seat)) talks.push({ seat: best.seat, moment: 'robbed', chance: 0.7 });
  if (winner === HUMAN) talks.push({ seat: PARTNER, moment: 'praise', chance: lost ? 0.7 : 0.3 });
  else talks.push({ seat: winner, moment: 'cut', chance: lost ? 0.7 : 0.25 });
  return talks;
}

/** What there is to say once a tarneeb round is over. */
export function roundTalk(declarer: number, made: boolean, swept: boolean): Talk[] {
  const ours = declarer % 2 === HUMAN;
  // The reader's partner speaks for the reader's bids too.
  const seat = ours ? PARTNER : declarer;
  if (swept) return [{ seat, moment: 'sweep', chance: 1 }];
  if (made) return [{ seat, moment: ours ? 'madePartner' : 'made', chance: 0.8 }];
  return [{ seat, moment: declarer === HUMAN ? 'fellPartner' : 'fell', chance: 0.9 }];
}

/** What there is to say about a trick nobody wanted, in تركس. */
export function penaltyTalk({ plays, winner }: FinishedTrick, contract: Contract): Talk[] {
  if (!isAi(winner)) return [];
  const has = (test: (card: Card) => boolean): boolean => plays.some((play) => test(play.card));
  const either = (one: Contract): boolean => contract === one || contract === 'complex';
  if (either('kingOfHearts') && has((card) => card.suit === 'H' && card.rank === 13)) return [{ seat: winner, moment: 'sheikh', chance: 1 }];
  if (either('queens') && has((card) => card.rank === 12)) return [{ seat: winner, moment: 'queen', chance: 0.6 }];
  return [];
}

/** What the last move at a tarneeb table gives the computer players to talk about. */
export function tarneebTalk(prev: TarneebRound | null, next: TarneebRound, bold = BOLD): Talk[] {
  if (!prev) return [{ seat: PARTNER, moment: 'hello', chance: 1 }];
  const bid = grown(prev.auction.actions, next.auction.actions);
  if (bid && 'value' in bid && bid.value >= bold && isAi(bid.seat)) return [{ seat: bid.seat, moment: 'boldBid', chance: 0.8 }];
  const trick = grown(prev.history, next.history);
  if (!trick) return [];
  const { declarer, auction, tricks } = next;
  if (next.phase !== 'complete' || declarer === null) return trickTalk(trick, next.trump);
  const took = tricks[teamOf(declarer)];
  return roundTalk(declarer, took >= (auction.highBid ?? 0), took === next.history.length);
}

/** The last word on a round of 41: whoever fell, the reader's partner for the reader, then whoever made a big bid. */
function endTalk41(round: TarneebRound): Talk[] {
  const seats = [0, 1, 2, 3].map((seat) => ({ seat, bid: bidOf(round, seat) ?? 0, took: tricksOf(round, seat) }));
  const loud = seats.toSorted((a, b) => b.bid - a.bid);
  return loud.flatMap(({ seat, bid, took }): Talk[] => {
    if (took < bid) return [seat === HUMAN ? { seat: PARTNER, moment: 'fellPartner', chance: 0.8 } : { seat, moment: 'fell', chance: 0.6 }];
    if (bid < DOUBLE_FROM) return [];
    return [seat === HUMAN ? { seat: PARTNER, moment: 'praise', chance: 0.9 } : { seat, moment: 'made', chance: 0.8 }];
  });
}

/** The same for طرنيب 41, where everyone has a number of their own to reach. */
export function talk41(prev: TarneebRound | null, next: TarneebRound): Talk[] {
  const trick = prev && grown(prev.history, next.history);
  if (!trick) return tarneebTalk(prev, next, BOLD_41);
  if (next.phase === 'complete') return endTalk41(next);
  const { winner } = trick;
  const home = isAi(winner) && tricksOf(next, winner) === bidOf(next, winner);
  return [...(home ? [{ seat: winner, moment: 'reached' as const, chance: 0.7 }] : []), ...trickTalk(trick, next.trump)];
}

/** The same for تركس: a doubled card, a costly trick, nothing to lay, or who emptied their hand first. */
export function trixTalk(prev: TrixGame | null, next: TrixGame): Talk[] {
  if (!prev) return next.options.teams ? [{ seat: PARTNER, moment: 'hello', chance: 1 }] : [];
  const { deal } = next;
  if (!deal) return [];
  const before = prev.deal?.contract === deal.contract ? prev.deal : null;
  if (deal.contract === 'trix') {
    const last = before?.contract === 'trix' ? before : null;
    const out = grown(last?.out, deal.out);
    if (out !== undefined) return deal.out.length === 1 && isAi(out) ? [{ seat: out, moment: 'done', chance: 1 }] : [];
    // A turn that laid nothing.
    return last && last.layout === deal.layout && last.turn !== deal.turn && isAi(last.turn) ? [{ seat: last.turn, moment: 'stuck', chance: 0.3 }] : [];
  }
  if (before?.phase === 'doubling' && deal.phase === 'playing') {
    return deal.doubled.filter(({ seat }) => isAi(seat)).map(({ seat }) => ({ seat, moment: 'doubled', chance: 0.8 }));
  }
  const trick = grown(before && before.contract !== 'trix' ? before.round.history : [], deal.round.history);
  return trick ? penaltyTalk(trick, deal.contract) : [];
}

/** Who has the last word once a match is over: the winner, or the reader's partner. */
export function matchTalk(winner: number | null, teams: boolean): Talk[] {
  if (winner === null) return [];
  if (winner !== HUMAN) return [{ seat: winner, moment: 'wonMatch', chance: 1 }];
  return [{ seat: teams ? PARTNER : 1, moment: teams ? 'wonTogether' : 'lostMatch', chance: 1 }];
}
