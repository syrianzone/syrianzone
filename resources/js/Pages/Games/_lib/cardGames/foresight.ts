// How the hard players think ahead: they deal the cards they cannot see to the
// other seats, a way that fits what has been shown, play the deal out from there
// with every card they may play now, and keep the card that does best on average.
//
// Nothing here looks at another hand. A game says what a seat knows (`Unseen`);
// the rest is a guess, a new one for every sample.

import type { Card, Suit } from '@/Domain/games/cards';
import { power } from './hand';
import type { Play, Seat } from './trick';

/** What one seat knows about the others. */
export interface Unseen {
  /** Every card that is neither in the seat's own hand nor played. */
  cards: Card[];
  /** How many cards each seat holds; 0 for the one who thinks. */
  counts: number[];
  /** Suits each seat has shown it does not have. */
  voids: ReadonlySet<Suit>[];
  /** Cards that lie open in a hand, by id. */
  open?: ReadonlyMap<string, Seat>;
}

/** The suits every seat has run out of, from what it played on other suits. */
export function voidsShown(tricks: readonly (readonly Play[])[], players: number): Set<Suit>[] {
  const voids = Array.from({ length: players }, () => new Set<Suit>());
  for (const plays of tricks) {
    for (const { seat, card } of plays) if (card.suit !== plays[0].card.suit) voids[seat].add(plays[0].card.suit);
  }
  return voids;
}

/** How often a deal that runs into a corner is dealt again before the voids are let go. */
const TRIES = 12;

/** One way the unseen cards may lie. The seat that thinks gets none. */
export function guessHands({ cards, counts, voids, open }: Unseen, random: () => number): Card[][] {
  const seats = counts.map((_, seat) => seat);
  for (let attempt = 0; ; attempt++) {
    const left = [...counts];
    const hands: Card[][] = counts.map(() => []);
    const give = (card: Card, seat: Seat): void => {
      hands[seat].push(card);
      left[seat] -= 1;
    };
    const loose: { card: Card; may: Seat[]; order: number }[] = [];
    for (const card of cards) {
      const holder = open?.get(card.id);
      if (holder !== undefined) give(card, holder);
      else loose.push({ card, may: seats.filter((seat) => counts[seat] > 0 && (attempt >= TRIES || !voids[seat].has(card.suit))), order: random() });
    }
    // The cards only few may hold find their place first.
    loose.sort((a, b) => a.may.length - b.may.length || a.order - b.order);
    const fits = loose.every(({ card, may }) => {
      const room = may.reduce((sum, seat) => sum + left[seat], 0);
      if (room <= 0) return false;
      let spot = random() * room;
      const seat = may.find((one) => (spot -= left[one]) < 0) ?? may.findLast((one) => left[one] > 0)!;
      give(card, seat);
      return true;
    });
    if (fits) return hands;
  }
}

/** Cards that come to the same thing: neighbours in the hand with no unseen card between them, and the same `cost`. One of each is enough to think about. */
export function distinctCards(legal: readonly Card[], unseen: readonly Card[], cost: (card: Card) => number = () => 0): Card[] {
  const sorted = legal.toSorted((a, b) => a.suit.localeCompare(b.suit) || power(a) - power(b));
  return sorted.filter((card, i) => {
    const below = sorted[i - 1];
    if (!below || below.suit !== card.suit || cost(below) !== cost(card)) return true;
    return unseen.some((other) => other.suit === card.suit && power(other) > power(below) && power(other) < power(card));
  });
}

/** How many standard errors a choice must be ahead of the usual one. Without it the luck of a few samples often speaks louder than the cards. */
const SURE = 0.75;

/**
 * The best of some choices over `playouts` games in all. The first is what a player
 * would usually do, and another takes its place only when it is clearly better. Every
 * sample tries each choice on the same guess, so luck is the same for all of them.
 */
export function bestChoice<Choice, World>(choices: readonly Choice[], playouts: number, guess: () => World, worth: (choice: Choice, world: World) => number): Choice {
  const [usual, ...others] = choices;
  if (others.length === 0) return usual;
  const samples = Math.max(2, Math.round(playouts / choices.length));
  const gains = others.map(() => ({ sum: 0, squares: 0 }));
  for (let sample = 0; sample < samples; sample++) {
    const world = guess();
    const plain = worth(usual, world);
    others.forEach((choice, i) => {
      const gain = worth(choice, world) - plain;
      gains[i].sum += gain;
      gains[i].squares += gain * gain;
    });
  }
  /** The gain of each, less what may be luck. */
  const scores = gains.map(({ sum, squares }) => sum / samples - (SURE * Math.sqrt(squares)) / samples);
  const best = Math.max(...scores);
  return best > 0 ? others[scores.indexOf(best)] : usual;
}

/** The choices with the usual one in front. */
export const usualFirst = <Choice,>(usual: Choice, choices: readonly Choice[], same: (a: Choice, b: Choice) => boolean = Object.is): Choice[] => [usual, ...choices.filter((choice) => !same(choice, usual))];
