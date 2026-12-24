import { describe, expect, it } from 'vitest';
import { PETALS, PIECES, PIECES_PER_PETAL, assignPieces, markPlaces } from './rosette';

const corners = (path: string) => [...path.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);

describe('the rosette', () => {
  it('has one piece for each of the 100 points, five to a petal', () => {
    expect(PETALS * PIECES_PER_PETAL).toBe(100);
    expect(PIECES).toHaveLength(100);
    expect(new Set(PIECES.map((piece) => piece.path)).size).toBe(100);
  });

  it('is made of four-sided pieces whose sides are all equal', () => {
    for (const piece of PIECES) {
      const points = corners(piece.path);
      expect(points).toHaveLength(4);
      const sides = points.map(([x, y], i) => {
        const [nx, ny] = points[(i + 1) % 4];
        return Math.hypot(nx - x, ny - y);
      });
      for (const side of sides) expect(side).toBeCloseTo(sides[0], 1);
    }
  });

  it('stays inside its 200 by 200 box and leaves the heart open', () => {
    const all = PIECES.flatMap((piece) => corners(piece.path)).map(([x, y]) => Math.hypot(x - 100, y - 100));
    expect(Math.max(...all)).toBeLessThanOrEqual(100);
    expect(Math.min(...all)).toBeGreaterThan(28);
  });

  it('gives each file as many neighbouring pieces as it has points and leaves the rest empty', () => {
    const owners = assignPieces([['economy', 35], ['justice', 0], ['housing', 7]]);
    expect(owners).toHaveLength(100);
    expect(owners.slice(0, 35).every((id) => id === 'economy')).toBe(true);
    expect(owners.slice(35, 42).every((id) => id === 'housing')).toBe(true);
    expect(owners.slice(42).every((id) => id === null)).toBe(true);
  });

  it('marks a file on its own pieces, wherever they start, unless they are too few to hold it', () => {
    const middles = PIECES.map(({ path }) => {
      const around = corners(path);
      return [0, 1].map((axis) => around.reduce((sum, corner) => sum + corner[axis] / 4, 0));
    });
    for (let before = 0; before <= 95; before++) {
      for (let count = 7; count <= 100 - before; count++) {
        const points = [['economy', before], ['justice', count]] as const;
        const mark = markPlaces(points).find(({ id }) => id === 'justice')!;
        const distances = middles.map(([x, y]) => Math.hypot(x - mark.x, y - mark.y));
        expect(assignPieces(points)[distances.indexOf(Math.min(...distances))], `${count} after ${before}`).toBe('justice');
      }
    }
    // Files with room for it carry their marks on one circle.
    const [first, ...rest] = markPlaces([['economy', 30], ['justice', 25], ['housing', 20], ['security', 25]])
      .map(({ x, y }) => Math.hypot(x - 100, y - 100));
    for (const distance of rest) expect(distance).toBeCloseTo(first, 5);
  });

  it('leaves out the marks that would touch the one beside them', () => {
    for (let before = 0; before <= 86; before++) {
      for (const [a, b] of [[5, 6], [6, 6], [6, 7], [7, 7], [7, 9]]) {
        const [first, second] = markPlaces([['economy', before], ['justice', a], ['housing', b]]).filter(({ id }) => id !== 'economy');
        if (second) expect(Math.hypot(first.x - second.x, first.y - second.y), `${a} and ${b} after ${before}`).toBeGreaterThan(24);
      }
    }
    expect(markPlaces([['economy', 6], ['justice', 7]]).map(({ id }) => id)).toEqual(['justice']);
  });
});
