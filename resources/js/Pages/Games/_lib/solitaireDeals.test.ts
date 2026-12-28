import { describe, expect, it } from 'vitest';
import { WINNABLE, anyDeal, dealNumbered } from './solitaireDeals';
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
    for (let i = 0; i < 200; i++) {
      const next = anyDeal(WINNABLE[0]);
      expect(WINNABLE).toContain(next);
      expect(next).not.toBe(WINNABLE[0]);
    }
  });
});
