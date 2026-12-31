import { describe, expect, it } from 'vitest';
import { KITCHEN } from './barsis';
import { HOME } from './ludo';
import { CLOTH, clothBox, clothSpot, glassSpot, turnsFor } from './racePlan';

const PIECES = [0, 1, 2, 3];

describe('the cloth', () => {
  it('has its squares side by side, from hem to hem', () => {
    for (let i = 0; i < 18; i++) {
      const [here, next] = [clothBox(i, i), clothBox(i + 1, i + 1)];
      expect(here.x + here.w).toBeCloseTo(next.x);
      expect(here.y + here.h).toBeCloseTo(next.y);
    }
    const last = clothBox(18, 18);
    expect(last.x + last.w + clothBox(0, 0).x).toBeCloseTo(CLOTH.w);
    expect(last.y + last.h + clothBox(0, 0).y).toBeCloseTo(CLOTH.h);
  });

  it("puts the reader's side at the bottom and their corner on the right", () => {
    expect(clothSpot(0, 0, 0).y).toBeGreaterThan(0.5);
    expect(clothSpot(0, 0, 0).x).toBeCloseTo(0.5);
    for (const k of PIECES) {
      expect(clothSpot(0, k, -1).x).toBeGreaterThan(0.5);
      expect(clothSpot(0, k, -1).y).toBeGreaterThan(0.5);
      expect(clothSpot(2, k, -1).x).toBeLessThan(0.5);
      expect(clothSpot(2, k, -1).y).toBeLessThan(0.5);
    }
  });

  it('keeps every piece on the cloth, and no two of them on one spot in the kitchen or beside it', () => {
    const spots = [0, 1, 2, 3].flatMap((arm) => PIECES.flatMap((k) => [clothSpot(arm, k, -1), clothSpot(arm, k, KITCHEN)]));
    for (const { x, y } of spots) {
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(1);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(1);
    }
    expect(new Set(spots.map(({ x, y }) => `${x.toFixed(3)},${y.toFixed(3)}`)).size).toBe(spots.length);
  });
});

describe('the window', () => {
  it("turns so that the reader's corner is at the bottom right, whatever their colour", () => {
    for (const color of [0, 1, 2, 3]) {
      for (const k of PIECES) {
        const { x, y } = glassSpot(color, k, -1, turnsFor(color));
        expect(x).toBeGreaterThan(0.6);
        expect(y).toBeGreaterThan(0.6);
      }
    }
  });

  it('gives the pieces that are home a place each', () => {
    const spots = [0, 1, 2, 3].flatMap((color) => PIECES.map((k) => glassSpot(color, k, HOME, 0)));
    expect(new Set(spots.map(({ x, y }) => `${x.toFixed(3)},${y.toFixed(3)}`)).size).toBe(16);
  });
});
