import { describe, expect, it } from 'vitest';
import { createDeck, type Card, type Suit } from '@/Domain/games/cards';
import { bestChoice, distinctCards, guessHands, usualFirst, voidsShown, type Unseen } from './foresight';

const card = (id: string): Card => ({ id, suit: id[0] as Suit, rank: Number(id.slice(1)), faceUp: true });
const cards = (ids: string): Card[] => ids.split(' ').map(card);
const plays = (ids: string, first = 0) => cards(ids).map((one, i) => ({ seat: (first + i) % 4, card: one }));

function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}

describe('guessing the other hands', () => {
  const spades = createDeck().filter(({ suit }) => suit === 'S');
  const hearts = createDeck().filter(({ suit }) => suit === 'H');
  const unseen: Unseen = { cards: [...spades, ...hearts], counts: [0, 9, 9, 8], voids: [new Set(), new Set<Suit>(['S']), new Set(), new Set()] };

  it('gives every unseen card to one seat, as many as each holds', () => {
    const random = seeded(4);
    for (let i = 0; i < 50; i++) {
      const hands = guessHands(unseen, random);
      expect(hands.map((hand) => hand.length)).toEqual([0, 9, 9, 8]);
      expect(new Set(hands.flat().map(({ id }) => id)).size).toBe(26);
      expect(hands[1].every(({ suit }) => suit === 'H')).toBe(true);
    }
  });

  it('leaves an open card where it lies', () => {
    const random = seeded(8);
    for (let i = 0; i < 20; i++) expect(guessHands({ ...unseen, open: new Map([['H13', 3]]) }, random)[3].some(({ id }) => id === 'H13')).toBe(true);
  });

  it('still deals when what was shown cannot be true for everyone', () => {
    const none = new Set<Suit>(['S', 'H']);
    expect(guessHands({ ...unseen, voids: [none, none, none, none] }, seeded(2)).map((hand) => hand.length)).toEqual([0, 9, 9, 8]);
  });
});

it('sees who has run out of a suit', () => {
  expect(voidsShown([plays('S5 S9 H2 S3'), plays('D4 C2', 2)], 4).map((suits) => [...suits])).toEqual([[], [], ['S'], ['D']]);
});

it('thinks about one of two cards that come to the same', () => {
  const legal = cards('S5 S6 S9 H12 H13');
  expect(distinctCards(legal, cards('S8 H2')).map(({ id }) => id)).toEqual(['H12', 'S5', 'S9']);
  expect(distinctCards(legal, cards('S8 H2'), ({ rank }) => (rank === 13 ? -75 : 0)).map(({ id }) => id)).toEqual(['H12', 'H13', 'S5', 'S9']);
});

describe('the best choice', () => {
  it('is the one that does best on average, on the same guesses', () => {
    let guesses = 0;
    expect(bestChoice([1, 2, 3], 30, () => ++guesses, (one, world) => (one === 2 ? 5 : 0) + world)).toBe(2);
    expect(guesses).toBe(10);
  });

  it('stays the usual one when the other is only sometimes better', () => {
    let guesses = 0;
    expect(bestChoice(['usual', 'other'], 20, () => ++guesses, (one, world) => (one === 'other' && world % 5 === 0 ? 1 : 0))).toBe('other');
    guesses = 0;
    expect(bestChoice(['usual', 'other'], 20, () => ++guesses, (one, world) => (one === 'other' ? (world % 2 === 0 ? 11 : -10) : 0))).toBe('usual');
  });

  it('puts the usual one in front once', () => {
    expect(usualFirst(3, [1, 2, 3])).toEqual([3, 1, 2]);
  });
});
