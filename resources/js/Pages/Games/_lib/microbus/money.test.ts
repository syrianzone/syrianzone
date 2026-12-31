import { describe, expect, it } from 'vitest';
import { CITIES } from './cities';
import { FULL_TRAY, NOTES, makeable, payments, sum, swapped, type Tray } from './money';

const EMPTY: Tray = { 10: 0, 25: 0, 50: 0, 100: 0, 200: 0, 500: 0 };
const worth = (tray: Tray): number => sum(NOTES.map((note) => note * tray[note]));

describe('change', () => {
  it('is made with the fewest notes, or not at all', () => {
    expect(makeable(75, FULL_TRAY)?.sort((a, b) => a - b)).toEqual([25, 50]);
    expect(makeable(15, FULL_TRAY)).toBeNull();
    expect(makeable(60, { ...FULL_TRAY, 10: 0 })).toBeNull();
    expect(makeable(0, FULL_TRAY)).toEqual([]);
  });

  it('is never asked for when no notes can make it', () => {
    for (const { fare } of CITIES) {
      const all = payments(fare, 4);
      expect(all.length, `fare ${fare}`).toBeGreaterThanOrEqual(5);
      for (const { people, paid, change } of all) {
        expect(change).toBe(paid - people * fare);
        expect(change === 0 || makeable(change, { 10: 9, 25: 9, 50: 9, 100: 9, 200: 9, 500: 9 }), `${change}`).toBeTruthy();
        expect([5, 15]).not.toContain(change);
      }
    }
  });

  it('of 100 takes four notes at most for one passenger, who is the first to pay', () => {
    for (const { id, fare } of CITIES) expect(makeable(100 - fare, FULL_TRAY)?.length, id).toBeLessThanOrEqual(4);
  });
});

describe('asking the bus for change', () => {
  const trays: Partial<Tray>[] = [{ 100: 1 }, { 50: 1 }, { 25: 1 }, { 25: 2 }, { 25: 1, 100: 1 }, { 200: 1 }, { 500: 1 }, { 10: 9, 25: 3 }];

  it.each(NOTES)('keeps the same money and fills the pile of %i', (want) => {
    for (const start of trays) {
      const tray = { ...EMPTY, ...start };
      const next = tray[want] ? null : swapped(tray, want);
      if (!next) continue;
      expect(next[want], JSON.stringify({ start, next })).toBeGreaterThan(0);
      expect(worth(next)).toBe(worth(tray));
      expect(NOTES.every((note) => next[note] >= 0)).toBe(true);
    }
  });

  it('breaks a note, gathers small ones, or finds nobody', () => {
    expect(swapped({ ...EMPTY, 200: 1 }, 25)).toEqual({ ...EMPTY, 25: 2, 50: 1, 100: 1 });
    expect(swapped({ ...EMPTY, 10: 5 }, 50)).toEqual({ ...EMPTY, 50: 1 });
    expect(swapped({ ...EMPTY, 25: 1 }, 10)).toBeNull();
    expect(swapped(EMPTY, 500)).toBeNull();
  });
});
