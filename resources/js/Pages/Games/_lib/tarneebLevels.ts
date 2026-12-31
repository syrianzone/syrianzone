// How طرنيب is played at each level, سوري 41 and the auction alike. The middle one
// is each game's own player (`tarneeb41Ai.ts`, `tarneebAi.ts`, who also sits at the
// online tables). The easy one misjudges its hand and misses cards; the hard one
// thinks ahead (`cardGames/foresight.ts`).

import { SUITS, createDeck, type Card, type Suit } from '@/Domain/games/cards';
import { bestChoice, distinctCards, guessHands, usualFirst, voidsShown, type Unseen } from './cardGames/foresight';
import { trickWinner, type Seat } from './cardGames/trick';
import type { Level } from './levels';
import { bid, chooseTrump, isRedeal, legalBids, legalPlays, pass, playCard, scoreRound, teamOf, type TarneebRound } from './tarneeb';
import { bestTrump, chooseBid, chooseTrump as pickTrump, choosePlay, estimateTricks } from './tarneebAi';
import { bid41, bidOf, score41 } from './tarneeb41';
import { chooseBid41, choosePlay41, expectedTricks } from './tarneeb41Ai';

/** One of the two games, as its middle player plays it. */
interface Way {
  /** What the seat on turn does, whatever the phase. */
  act: (round: TarneebRound, seat: Seat) => TarneebRound;
  card: (round: TarneebRound, seat: Seat) => Card;
  /** Points of the seat's side over the other side's, for a finished round. */
  worth: (round: TarneebRound, seat: Seat) => number;
  /** How badly a hand of thirteen fits what its seat has said; 0 when it does. */
  odd: (round: TarneebRound, seat: Seat, hand: Card[]) => number;
}

const syrian41: Way = {
  act: (round, seat) => (round.phase === 'bidding' ? bid41(round, seat, chooseBid41(round, seat)) : playCard(round, seat, choosePlay41(round, seat))),
  card: choosePlay41,
  worth: (round, seat) => score41(round).reduce((sum, points, other) => sum + (teamOf(other) === teamOf(seat) ? points : -points), 0),
  odd: (round, seat, hand) => {
    const said = bidOf(round, seat);
    if (said === null) return 0;
    const off = said - expectedTricks(hand, round.trump);
    // Nobody can say less than three, so a three may be a very poor hand.
    return said === 3 ? Math.max(0, -off) : Math.abs(off);
  },
};

const auction: Way = {
  act: (round, seat) => {
    if (round.phase === 'trump') return chooseTrump(round, seat, pickTrump(round, seat));
    if (round.phase === 'playing') return playCard(round, seat, choosePlay(round, seat));
    const value = chooseBid(round, seat);
    return value === null ? pass(round, seat) : bid(round, seat, value);
  },
  card: choosePlay,
  worth: (round, seat) => {
    if (isRedeal(round)) return 0;
    const points = scoreRound(round);
    return points[teamOf(seat)] - points[teamOf(seat) === 0 ? 1 : 0];
  },
  odd: (round, seat, hand) => {
    const said = round.auction.actions.findLast((action) => action.seat === seat && 'value' in action);
    if (!said || !('value' in said)) return 0;
    return Math.max(0, said.value - (seat === round.declarer && round.trump ? estimateTricks(hand, round.trump) : bestTrump(hand).tricks));
  },
};

const wayOf = (round: TarneebRound): Way => (round.flipped ? syrian41 : auction);

/** Rounds the hard player plays out in its head for a card, and how many times that for what is said once a round. */
const PLAYOUTS = 80;
const ONCE = 1.5;
/** Guesses made for one that is used: the one that fits the bids best. */
const GUESSES = 3;

function playOut(round: TarneebRound, way: Way): TarneebRound {
  let now = round;
  while (now.turn !== null) now = way.act(now, now.turn);
  return now;
}

/** What a seat can know: its own cards, the played ones, the suits others ran out of, and the card that was turned up. */
function unseenBy(round: TarneebRound, seat: Seat): Unseen {
  const tricks = [...round.history.map(({ plays }) => plays), round.trick];
  const gone = new Set([...round.hands[seat], ...tricks.flat().map(({ card }) => card)].map(({ id }) => id));
  const { flipped, dealer } = round;
  return {
    cards: createDeck().filter(({ id }) => !gone.has(id)),
    counts: round.hands.map((hand, other) => (other === seat ? 0 : hand.length)),
    voids: voidsShown(tricks, round.hands.length),
    open: flipped && dealer !== seat && !gone.has(flipped.id) ? new Map([[flipped.id, dealer]]) : undefined,
  };
}

/** The same round with a guess in the other hands: of a few, the one that goes best with what was said. */
function guesser(round: TarneebRound, seat: Seat, way: Way, random: () => number): () => TarneebRound {
  const unseen = unseenBy(round, seat);
  const played = [...round.history.flatMap(({ plays }) => plays), ...round.trick];
  const before = round.hands.map((_, other) => played.filter((play) => play.seat === other).map(({ card }) => card));
  const guess = (): { hands: Card[][]; off: number } => {
    const hands = guessHands(unseen, random).map((hand, other) => (other === seat ? round.hands[seat] : hand));
    return { hands, off: hands.reduce((sum, hand, other) => sum + (other === seat ? 0 : way.odd(round, other, [...hand, ...before[other]])), 0) };
  };
  return () => {
    const guesses = Array.from({ length: GUESSES }, guess);
    return { ...round, hands: guesses.reduce((best, one) => (one.off < best.off ? one : best)).hands };
  };
}

function think(round: TarneebRound, seat: Seat, random: () => number, playouts: number): TarneebRound {
  const way = wayOf(round);
  const guess = guesser(round, seat, way, random);
  /** The choice that leaves the seat's side best off, `apply` being what it does to a round. */
  const decide = <Choice,>(choices: readonly Choice[], count: number, apply: (round: TarneebRound, choice: Choice) => TarneebRound): TarneebRound =>
    apply(round, bestChoice(choices, count, guess, (choice, world) => way.worth(playOut(apply(world, choice), way), seat)));

  if (round.phase === 'playing') {
    return decide(usualFirst(way.card(round, seat), distinctCards(legalPlays(round, seat), unseenBy(round, seat).cards)), playouts, (now, card) => playCard(now, seat, card));
  }
  if (round.phase === 'trump') return decide(usualFirst(pickTrump(round, seat), SUITS), playouts * ONCE, (now, suit: Suit) => chooseTrump(now, seat, suit));
  if (round.flipped) {
    const usual = chooseBid41(round, seat);
    const near = legalBids(round).filter((value) => Math.abs(value - usual) <= 1);
    return decide(usualFirst(usual, near), playouts * ONCE, (now, value) => bid41(now, seat, value));
  }
  // Pass, or the lowest bid that stands.
  return decide(usualFirst(chooseBid(round, seat), [null, ...legalBids(round).slice(0, 1)]), playouts * ONCE, (now, value) => (value === null ? pass(now, seat) : bid(now, seat, value)));
}

/** How often the easy player misses the right card, and how often its number is one off. */
const SLIPS = 0.3;
const MISCOUNTS = 0.15;

/** A card the hand could spare: never against the partner who has the trick, and never a trump led for nothing. */
function slipCard(round: TarneebRound, seat: Seat, random: () => number): Card {
  const right = wayOf(round).card(round, seat);
  const { trick, trump } = round;
  if (random() >= SLIPS || (trick.length > 0 && teamOf(trickWinner(trick, trump).seat) === teamOf(seat))) return right;
  const others = legalPlays(round, seat).filter((card) => card.id !== right.id && (trick.length > 0 || card.suit !== trump));
  return others.length > 0 ? others[Math.floor(random() * others.length)] : right;
}

function slip(round: TarneebRound, seat: Seat, random: () => number): TarneebRound {
  if (round.phase === 'playing') return playCard(round, seat, slipCard(round, seat, random));
  if (round.phase === 'bidding' && round.flipped && random() < MISCOUNTS) {
    const value = chooseBid41(round, seat) + (random() < 0.6 ? 1 : -1);
    return bid41(round, seat, legalBids(round).includes(value) ? value : chooseBid41(round, seat));
  }
  return wayOf(round).act(round, seat);
}

/** The round after the seat on turn has bid, named the trump or played, at this level. */
export function actAt(level: Level, round: TarneebRound, seat: Seat, random: () => number = Math.random, playouts = PLAYOUTS): TarneebRound {
  if (level === 'hard') return think(round, seat, random, playouts);
  return level === 'easy' ? slip(round, seat, random) : wayOf(round).act(round, seat);
}
