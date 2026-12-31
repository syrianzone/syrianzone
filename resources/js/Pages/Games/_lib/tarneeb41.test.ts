import { describe, expect, it } from 'vitest';
import { legalBids, legalPlays, playCard, type TarneebRound } from './tarneeb';
import { applyRound41, bid41, bidOf, bidValue, createMatch41, createRound41, score41, tricksOf } from './tarneeb41';

/** A shuffle that is the same every run. */
function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

const bidAll = (round: TarneebRound, bids: number[]): TarneebRound =>
  bids.reduce((current, value) => bid41(current, current.turn ?? 0, value), round);

const playOut = (round: TarneebRound): TarneebRound => {
  let current = round;
  while (current.turn !== null) current = playCard(current, current.turn, legalPlays(current, current.turn)[0]);
  return current;
};

describe('the flipped card', () => {
  it('is the last card dealt to the dealer, who keeps it', () => {
    for (const dealer of [0, 1, 2, 3]) {
      const round = createRound41(dealer, seeded(dealer + 1));
      expect(round.flipped).toEqual(round.hands[dealer][12]);
      expect(round.hands.map((hand) => hand.length)).toEqual([13, 13, 13, 13]);
    }
  });

  it('makes the other suit of its colour the trump', () => {
    const twins = new Map(
      Array.from({ length: 60 }, (_, seed) => createRound41(0, seeded(seed))).map((round) => [round.flipped?.suit, round.trump]),
    );
    expect(Object.fromEntries(twins)).toEqual({ S: 'C', C: 'S', H: 'D', D: 'H' });
  });

  it('is still known when the bids and the tricks are over', () => {
    const start = createRound41(1, seeded(3));
    const end = playOut(bidAll(start, [3, 3, 3, 3]));
    expect([end.flipped, end.trump]).toEqual([start.flipped, start.trump]);
  });
});

describe('bidding', () => {
  it('starts at 3 for every seat, whatever the others said', () => {
    let round = createRound41(0, seeded(1));
    expect(round.turn).toBe(1);
    expect(legalBids(round)).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
    round = bid41(round, 1, 7);
    expect(round.turn).toBe(2);
    expect(legalBids(round)[0]).toBe(3);
    round = bid41(round, 2, 3);
    expect([0, 1, 2, 3].map((seat) => bidOf(round, seat))).toEqual([null, 7, 3, null]);
  });

  it('refuses a bid under 3, over 13, out of turn or after everyone has spoken', () => {
    const round = createRound41(0, seeded(1));
    expect(() => bid41(round, 1, 2)).toThrow();
    expect(() => bid41(round, 1, 14)).toThrow();
    expect(() => bid41(round, 2, 3)).toThrow();
    expect(() => bid41(bidAll(round, [3, 3, 3, 3]), 1, 3)).toThrow();
  });

  it('gives the lead to the first who bid, not to the highest', () => {
    const round = bidAll(createRound41(2, seeded(1)), [3, 6, 3, 4]);
    expect(round.phase).toBe('playing');
    expect(round.turn).toBe(3);
  });
});

describe('scoring', () => {
  it('counts a bid of 5 or more twice', () => {
    expect([3, 4, 5, 6, 13].map(bidValue)).toEqual([3, 4, 10, 12, 26]);
  });

  it('pays each seat its own bid, and takes it when the seat fell short', () => {
    const round = playOut(bidAll(createRound41(0, seeded(7)), [3, 5, 4, 3]));
    expect(round.phase).toBe('complete');
    const took = [0, 1, 2, 3].map((seat) => tricksOf(round, seat));
    expect(took.reduce((sum, n) => sum + n)).toBe(13);
    expect(score41(round)).toEqual(
      [3, 3, 5, 4].map((bid, seat) => (took[seat] >= bid ? bidValue(bid) : -bidValue(bid))),
    );
  });

  it('has no score while the round runs', () => {
    expect(() => score41(createRound41(0, seeded(1)))).toThrow();
  });
});

describe('the match', () => {
  const at = (...scores: number[]) => ({ ...createMatch41(), scores });

  it('is won by a pair with one partner on 41 and the other above zero', () => {
    expect(applyRound41(at(38, 0, 2, 0), [3, 3, 3, 3]).winner).toBe(0);
    expect(applyRound41(at(0, 38, 0, 2), [3, 3, 3, 3]).winner).toBe(1);
  });

  it('goes on while the partner has nothing', () => {
    expect(applyRound41(at(38, 0, 0, 0), [4, 3, -3, 3]).winner).toBeNull();
    expect(applyRound41(at(38, 0, 3, 0), [4, 3, -3, 3]).winner).toBeNull();
  });

  it('goes to the higher pair when both get there together, and on when they are level', () => {
    expect(applyRound41(at(38, 38, 10, 5), [3, 3, 3, 3]).winner).toBe(0);
    expect(applyRound41(at(38, 38, 10, 10), [3, 3, 3, 3]).winner).toBeNull();
  });

  it('passes the deal to the right after every round', () => {
    const next = applyRound41(createMatch41(), [3, 3, 3, 3]);
    expect(next).toMatchObject({ round: 1, dealer: 1, scores: [3, 3, 3, 3], winner: null });
  });
});
