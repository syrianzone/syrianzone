// A طرنيب 41 opponent. It says the number that pays best for the tricks its
// hand is likely to take, then plays for that number: its own first, its
// partner's next, and against the other pair once both are home.

import { SUITS, type Card, type Suit } from '@/Domain/games/cards';
import { groupBySuit, highest, lowest, power } from './cardGames/hand';
import { beats, trickWinner, type Seat } from './cardGames/trick';
import { TARNEEB_PLAYERS, legalBids, legalPlays, type TarneebRound } from './tarneeb';
import { bidOf, bidValue, tricksOf } from './tarneeb41';

/** How far a hand strays from its estimate, in tricks. */
const SPREAD = 0.8;
/** What each seat adds to its hand before it speaks: Hadi is bold, Nour a little, Makdous counts his tricks. */
const DARING = [0, 0.45, 0, 0.2];

/*
 * What each part of a hand is worth, fitted to the tricks these players took in
 * 24,000 hands: every trump, the trumps that win on their own, the high cards
 * of the other suits, and the short suits a small trump can cut.
 */
const HAND_START = -0.9;
const PER_TRUMP = 0.7;
const TRUMP_HONOURS: Record<number, number> = { 14: 0.9, 13: 0.75, 12: 0.45, 11: 0.2 };
const SHORT_SUIT = [0.55, 0.3];

function plainSuit(cards: Card[]): number {
  const held = new Set(cards.map(power));
  const ace = held.has(14) ? 0.85 : 0;
  const king = held.has(13) && cards.length > 1 ? 0.6 : 0;
  const queen = held.has(12) && cards.length > 2 ? 0.25 : 0;
  return ace + king + queen + (SHORT_SUIT[cards.length] ?? 0);
}

/** The tricks a hand is likely to take alone. */
export function expectedTricks(hand: Card[], trump: Suit | null): number {
  const suits = groupBySuit(hand);
  return SUITS.reduce(
    (sum, suit) =>
      suit === trump
        ? suits[suit].reduce((held, card) => held + PER_TRUMP + (TRUMP_HONOURS[power(card)] ?? 0), sum)
        : sum + plainSuit(suits[suit]),
    HAND_START,
  );
}

/** The chance of taking at least `bid` tricks. */
const chanceOf = (bid: number, expected: number): number => 1 / (1 + Math.exp(((bid - 0.5 - expected) / SPREAD) * 1.7));

export function chooseBid41(round: TarneebRound, seat: Seat): number {
  const expected = expectedTricks(round.hands[seat], round.trump) + DARING[seat];
  const worth = (bid: number): number => bidValue(bid) * (2 * chanceOf(bid, expected) - 1);
  return legalBids(round).reduce((best, bid) => (worth(bid) > worth(best) ? bid : best));
}

/** Tricks a seat still owes its bid. */
const owes = (round: TarneebRound, seat: Seat): number => Math.max(0, (bidOf(round, seat) ?? 0) - tricksOf(round, seat));

/** The card that costs least: a small one from a plain suit before any trump. */
function discard(legal: Card[], trump: Suit | null): Card {
  const plain = legal.filter((card) => card.suit !== trump);
  return lowest(plain.length > 0 ? plain : legal);
}

export function choosePlay41(round: TarneebRound, seat: Seat): Card {
  const legal = legalPlays(round, seat);
  if (legal.length === 0) throw new Error(`seat ${seat} has no legal play`);
  if (legal.length === 1) return legal[0];
  const partner = (seat + 2) % TARNEEB_PLAYERS;
  const mine = owes(round, seat);

  if (round.trick.length === 0) return lead(round, legal, mine > 0);

  const { trump } = round;
  const led = round.trick[0].card.suit;
  const current = trickWinner(round.trick, trump);
  const winning = legal.filter((card) => beats(card, current.card, led, trump));
  if (winning.length === 0) return discard(legal, trump);
  const last = round.trick.length === TARNEEB_PLAYERS - 1;
  // The partner's trick is left alone while they need it more.
  if (current.seat === partner && owes(round, partner) >= mine && (last || power(current.card) >= 12 || current.card.suit === trump)) {
    return discard(legal, trump);
  }
  if (mine === 0 && current.seat !== partner && owes(round, current.seat) === 0 && owes(round, partner) === 0) return discard(legal, trump);
  // Last to play, the smallest winner is enough; before that, a plain suit needs its best.
  const plain = winning.filter((card) => card.suit === led);
  return last || plain.length === 0 || led === trump ? lowest(winning) : highest(plain);
}

function lead(round: TarneebRound, legal: Card[], hungry: boolean): Card {
  const plain = legal.filter((card) => card.suit !== round.trump);
  if (hungry) {
    const ace = plain.find((card) => power(card) === 14);
    if (ace) return ace;
    const best = legal.filter((card) => isTop(round, card));
    if (best.length > 0) return best[0];
    // Nothing sure: shorten a suit, so that a trump can take the next one.
    const suits = groupBySuit(plain);
    const short = SUITS.filter((suit) => suits[suit].length > 0).toSorted((a, b) => suits[a].length - suits[b].length)[0];
    if (short) return lowest(suits[short]);
  }
  return discard(legal, round.trump);
}

/** Every higher card of its suit has been played. */
function isTop(round: TarneebRound, card: Card): boolean {
  const gone = round.history.flatMap((trick) => trick.plays).filter((play) => play.card.suit === card.suit && power(play.card) > power(card));
  return gone.length === 14 - power(card);
}
