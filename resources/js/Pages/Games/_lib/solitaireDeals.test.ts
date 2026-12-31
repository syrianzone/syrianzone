import { describe, expect, it } from 'vitest';
import type { Level } from './levels';
import { hintFor, isSettled, takeStep } from './solitaire';
import { DEALS, WINNABLE, anyDeal, dealNumbered } from './solitaireDeals';
import { solves } from './solitaireSolver.testing';

describe('the deals that can be won', () => {
  it('are kept as numbers going up, 2,580 of them', () => {
    expect(WINNABLE).toHaveLength(2_580);
    expect(new Set(WINNABLE).size).toBe(WINNABLE.length);
    expect([...WINNABLE].sort((a, b) => a - b)).toEqual([...WINNABLE]);
    expect(WINNABLE[WINNABLE.length - 1]).toBeLessThan(4_096);
  });

  // The deal of the day is the same for everybody only while a number keeps its cards.
  it('are the same cards for the same number, always', () => {
    const ids = dealNumbered(WINNABLE[0]).tableau.map((column) => column.map((card) => card.id).join(' '));
    expect(ids).toMatchInlineSnapshot(`
      [
        "C5",
        "C12 D13",
        "S2 C13 D5",
        "D6 H11 S7 C3",
        "S13 D10 D9 H6 S4",
        "H5 D8 S6 D12 D7 D1",
        "H4 C7 S9 C11 H2 C1 C9",
      ]
    `);
    expect(dealNumbered(WINNABLE[0])).toEqual(dealNumbered(WINNABLE[0]));
  });

  it('have a way through: the solver finds one again', () => {
    for (let i = 0; i < 24; i++) {
      const number = WINNABLE[(i * 107) % WINNABLE.length];
      expect(solves(dealNumbered(number)), `deal ${number}`).toBe(true);
    }
  });

  it('do not come twice in a row', () => {
    for (const level of ['easy', 'medium', 'hard'] as const) {
      const [first] = DEALS[level];
      for (let i = 0; i < 100; i++) {
        const next = anyDeal(level, first);
        expect(DEALS[level]).toContain(next);
        expect(next).not.toBe(first);
      }
    }
  });
});

describe('the deals of a level', () => {
  const sample = (level: Level, count: number): number[] => Array.from({ length: count }, (_, i) => DEALS[level][(i * 107) % DEALS[level].length]);

  it('are proven ones, the same cards for a number at every level', () => {
    expect([DEALS.easy.length, DEALS.medium.length, DEALS.hard.length]).toEqual([1_015, 2_580, 2_046]);
    const proven = new Set(WINNABLE);
    expect([...DEALS.easy, ...DEALS.hard].every((number) => proven.has(number))).toBe(true);
    expect(dealNumbered(WINNABLE[0], 'hard')).toEqual({ ...dealNumbered(WINNABLE[0]), by: 3 });
  });

  it('are won by the hints alone when they are easy', () => {
    for (const number of sample('easy', 12)) {
      let deal = dealNumbered(number, 'easy');
      for (let i = 0; i < 300 && !isSettled(deal); i++) {
        const hint = hintFor(deal);
        if (hint === null) break;
        deal = takeStep(deal, hint);
      }
      expect(isSettled(deal), `deal ${number}`).toBe(true);
    }
  });

  it('have a way through by threes when they are hard', () => {
    for (const number of sample('hard', 16)) expect(solves(dealNumbered(number, 'hard'), 12_000), `deal ${number}`).toBe(true);
  });
});
