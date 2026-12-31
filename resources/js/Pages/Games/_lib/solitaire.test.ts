import { describe, expect, it } from 'vitest';
import type { Card, Suit } from '@/Domain/games/cards';
import { applyMove, bestPlace, canMove, createDeal, drawStock, hintFor, isSettled, isWon, liftable, seeded, sendNext, topsToCome, type Deal, type Destination, type Source } from './solitaire';

const card = (rank: number, suit: Suit, faceUp = true): Card => ({
  id: `${suit}${rank}`,
  rank,
  suit,
  faceUp,
});

/** A board with only the given tableau columns, each of `card`s. */
const board = (tableau: Card[][]): Deal => ({
  stock: [],
  waste: [],
  foundations: [[], [], [], []],
  tableau: [...tableau, ...Array.from({ length: 7 - tableau.length }, () => [] as Card[])],
});

describe('createDeal', () => {
  it('deals columns of 1..7 cards, one face up each, and a 24-card stock', () => {
    const deal = createDeal(() => 0.42);
    expect(deal.tableau.map((c) => c.length)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(deal.tableau.map((c) => c.filter((x) => x.faceUp).length)).toEqual([1, 1, 1, 1, 1, 1, 1]);
    expect(deal.stock).toHaveLength(24);
    expect(deal.stock.every((c) => !c.faceUp)).toBe(true);
    expect(deal.waste).toHaveLength(0);
  });
});

describe('liftable', () => {
  it('lifts a whole face-up run but never a face-down card', () => {
    const deal = board([[card(13, 'S', false), card(12, 'H'), card(11, 'S')]]);
    expect(liftable(deal, { kind: 'tableau', column: 0, cardIndex: 1 })?.map((c) => c.rank)).toEqual([12, 11]);
    expect(liftable(deal, { kind: 'tableau', column: 0, cardIndex: 0 })).toBeNull();
  });
});

describe('tableau moves', () => {
  it('stacks descending and alternating, and flips the card it uncovers', () => {
    const deal = board([[card(4, 'S', false), card(5, 'H')], [card(6, 'C')]]);
    const from = { kind: 'tableau', column: 0, cardIndex: 1 } as const;
    const to = { kind: 'tableau', column: 1 } as const;
    expect(canMove(deal, from, to)).toBe(true);
    const next = applyMove(deal, from, to);
    expect(next.tableau[0]).toHaveLength(1);
    expect(next.tableau[0][0].faceUp).toBe(true); // 4S was uncovered
    expect(next.tableau[1].map((c) => c.rank)).toEqual([6, 5]);
  });

  it('only lets a king start an empty column', () => {
    const king = board([[card(13, 'S')]]);
    expect(canMove(king, { kind: 'tableau', column: 0, cardIndex: 0 }, { kind: 'tableau', column: 1 })).toBe(true);
    const five = board([[card(5, 'S')]]);
    expect(canMove(five, { kind: 'tableau', column: 0, cardIndex: 0 }, { kind: 'tableau', column: 1 })).toBe(false);
  });
});

describe('foundations', () => {
  it('builds up by suit, ace first', () => {
    const deal = board([]);
    deal.waste = [card(3, 'S')];
    expect(canMove(deal, { kind: 'waste' }, { kind: 'foundation', index: 0 })).toBe(false); // no 2 yet
    deal.foundations[0] = [card(1, 'S'), card(2, 'S')];
    expect(canMove(deal, { kind: 'waste' }, { kind: 'foundation', index: 0 })).toBe(true);
    expect(canMove(deal, { kind: 'waste' }, { kind: 'foundation', index: 1 })).toBe(false);
  });
});

describe('drawStock', () => {
  it('draws the top stock card face up, then recycles the waste', () => {
    const deal = board([]);
    deal.stock = [card(1, 'S', false), card(2, 'H', false)];
    const drawn = drawStock(deal);
    expect(drawn.waste.map((c) => c.rank)).toEqual([2]);
    expect(drawn.waste[0].faceUp).toBe(true);
    expect(drawn.stock.map((c) => c.rank)).toEqual([1]);

    const emptied = drawStock(drawn); // draws the 1, stock now empty
    const recycled = drawStock(emptied); // nothing to draw, so flip the waste back
    expect(recycled.stock.map((c) => c.rank)).toEqual([1, 2]);
    expect(recycled.stock.every((c) => !c.faceUp)).toBe(true);
    expect(recycled.waste).toHaveLength(0);
  });
});

/** Every card of a suit up to `rank`, home. */
const home = (suit: Suit, rank: number): Card[] => Array.from({ length: rank }, (_, i) => card(i + 1, suit));

describe('bestPlace', () => {
  it('sends a card home before anywhere else', () => {
    const deal = board([[card(3, 'S', false), card(2, 'S')], [card(3, 'H')]]);
    deal.foundations[0] = home('S', 1);
    expect(bestPlace(deal, { kind: 'tableau', column: 0, cardIndex: 1 })).toEqual({ kind: 'foundation', index: 0 });
  });

  it('tries the next place when the same card is tapped again', () => {
    const deal = board([[card(5, 'H')], [card(6, 'C')], [card(6, 'S')]]);
    const first = bestPlace(deal, { kind: 'tableau', column: 0, cardIndex: 0 });
    expect(first).toEqual({ kind: 'tableau', column: 1 });
    const moved = applyMove(deal, { kind: 'tableau', column: 0, cardIndex: 0 }, { kind: 'tableau', column: 1 });
    expect(bestPlace(moved, { kind: 'tableau', column: 1, cardIndex: 1 }, [{ kind: 'tableau', column: 0 }])).toEqual({ kind: 'tableau', column: 2 });
  });

  it('reaches every place of a card that can also go home, for whoever cannot drag', () => {
    let deal = board([[card(6, 'S'), card(5, 'H')], [card(6, 'C')]]);
    const hearts = 1;
    deal.foundations[hearts] = home('H', 4);
    let from: Source = { kind: 'tableau', column: 0, cardIndex: 1 };
    const tried: Destination[] = [{ kind: 'tableau', column: 0 }];
    const tap = (): Destination | null => {
      const to = bestPlace(deal, from, tried);
      if (!to) return null;
      deal = applyMove(deal, from, to);
      tried.push(to);
      from = to.kind === 'foundation' ? to : { ...to, cardIndex: deal.tableau[to.column].length - 1 };
      return to;
    };
    expect([tap(), tap(), tap(), tap()]).toEqual([
      { kind: 'foundation', index: hearts },
      { kind: 'tableau', column: 1 },
      { kind: 'tableau', column: 0 },
      { kind: 'foundation', index: hearts },
    ]);
  });

  it('leaves a king that already stands on the cloth where it is', () => {
    expect(bestPlace(board([[card(13, 'S')]]), { kind: 'tableau', column: 0, cardIndex: 0 })).toBeNull();
    expect(bestPlace(board([[card(4, 'D', false), card(13, 'S')]]), { kind: 'tableau', column: 0, cardIndex: 1 })).toEqual({ kind: 'tableau', column: 1 });
  });

  it('knows when a card has nowhere to go', () => {
    expect(bestPlace(board([[card(5, 'H')], [card(6, 'D')]]), { kind: 'tableau', column: 0, cardIndex: 0 })).toBeNull();
  });
});

describe('a stock that gives three cards at once', () => {
  const card = (rank: number): Card => ({ id: `S${rank}`, suit: 'S', rank, faceUp: false });
  const pack = (...ranks: number[]): Deal => ({ stock: ranks.map(card), waste: [], foundations: [[], [], [], []], tableau: [[], [], [], [], [], [], []], by: 3 });
  const ranks = (cards: Card[]): number[] => cards.map(({ rank }) => rank);

  it('turns them over so the third lies on top, and the last ones when fewer are left', () => {
    const once = drawStock(pack(5, 4, 3, 2, 9));
    expect(ranks(once.waste)).toEqual([9, 2, 3]);
    const twice = drawStock(once);
    expect(ranks(twice.waste)).toEqual([9, 2, 3, 4, 5]);
    expect(ranks(drawStock(twice).stock)).toEqual([5, 4, 3, 2, 9]);
    expect(drawStock(twice).by).toBe(3);
  });

  it('knows which of them will ever come to the top', () => {
    expect(topsToCome(7, 0, 3)).toEqual([3, 6, 7]);
    expect(topsToCome(7, 2, 3)).toEqual([2, 5, 7, 3, 6]);
    expect(topsToCome(3, 0, 1)).toEqual([1, 2, 3]);
    // The ace is the second of three, so it stays under the third.
    expect(hintFor(pack(9, 1, 8))).toBeNull();
    expect(hintFor(pack(1, 9, 8))).toBe('draw');
    expect(hintFor({ ...pack(9, 1, 8), by: undefined })).toBe('draw');
  });
});

describe('hintFor', () => {
  it('turns up a hidden card before it moves one for nothing', () => {
    const deal = board([[card(9, 'S', false), card(5, 'H')], [card(6, 'C')], [card(5, 'D')]]);
    expect(hintFor(deal)).toEqual({ from: { kind: 'tableau', column: 0, cardIndex: 1 }, to: { kind: 'tableau', column: 1 } });
  });

  it('looks through the stock, and says so when nothing there helps', () => {
    const deal = board([[card(9, 'S', false), card(7, 'H')], [card(7, 'D')]]);
    deal.stock = [card(4, 'S', false), card(6, 'C', false)];
    expect(hintFor(deal)).toBe('draw');
    deal.stock = [card(4, 'S', false)];
    expect(hintFor(deal)).toBeNull();
  });
});

describe('a settled board', () => {
  it('has no card left face down, and goes home by itself, the lowest first', () => {
    let deal = board([[card(13, 'H'), card(12, 'S')], [card(13, 'S')]]);
    deal.foundations = [home('S', 11), home('H', 12), home('D', 13), home('C', 13)];
    expect(isSettled(deal)).toBe(true);
    const order: string[] = [];
    while (!isWon(deal)) {
      const next = sendNext(deal);
      expect(next).not.toBe(deal);
      order.push(next.foundations.flat().find((one) => !deal.foundations.flat().some(({ id }) => id === one.id))!.id);
      deal = next;
    }
    expect(order).toEqual(['S12', 'S13', 'H13']);
    expect(isSettled(board([[card(2, 'S', false), card(3, 'S')]]))).toBe(false);
  });
});

describe('seeded', () => {
  it('gives the same row of numbers for the same seed', () => {
    const row = (seed: number): number[] => {
      const next = seeded(seed);
      return [next(), next(), next()];
    };
    expect(row(7)).toEqual(row(7));
    expect(row(7)).not.toEqual(row(8));
    for (const value of row(7)) expect(value).toBeGreaterThanOrEqual(0);
    for (const value of row(7)) expect(value).toBeLessThan(1);
  });
});
