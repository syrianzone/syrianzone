import type { Level } from '../levels';
import { SHAPES, SPOTS, dropBits, spotsFor, type Bits } from './tray';

// Which three pieces come next. They are drawn by chance, but never three that
// cannot all be put down: some order of them, in some places, always works.

export const HAND = 3;

/** The number of cells of each shape. */
export const sizeOf = (shapeNo: number): number => SHAPES[shapeNo].cells.length;

/** How often a piece comes, by its number of cells: easy brings small ones, hard large and crooked ones. */
const WEIGHTS: Record<Level, readonly number[]> = {
  //      1    2    3    4    5    6    9 cells
  easy: [0.5, 1.6, 1.5, 1.0, 0.45, 0.5, 0, 0, 0.25],
  medium: [0.25, 1.1, 1.3, 1.1, 0.7, 0.75, 0, 0, 0.45],
  hard: [0, 0.3, 0.7, 1.15, 1.35, 1.1, 0, 0, 1.2],
};

/** Shapes that leave holes: steps, bumps and hooks. They are rarer on the easy level. */
const CROOKED = new Set(SHAPES.flatMap(({ cells, rows, cols }, i) => (cells.length < rows * cols ? [i] : [])));
const CROOKED_SHARE: Record<Level, number> = { easy: 0.45, medium: 0.65, hard: 1.1 };

const weightsAt = (level: Level): readonly number[] => SHAPES.map((_, i) => WEIGHTS[level][sizeOf(i) - 1] * (CROOKED.has(i) ? CROOKED_SHARE[level] : 1));
const WEIGHT: Record<Level, readonly number[]> = { easy: weightsAt('easy'), medium: weightsAt('medium'), hard: weightsAt('hard') };

function drawn(weights: readonly number[], random: () => number): number {
  let left = random() * weights.reduce((sum, weight) => sum + weight, 0);
  const found = weights.findIndex((weight) => (left -= weight) < 0);
  return found < 0 ? weights.length - 1 : found;
}

/** Whether all of these shapes can be put down one after the other, in the best order and places. */
export function playable(on: Bits, shapes: readonly number[]): boolean {
  if (shapes.length === 0) return true;
  // The large ones first: when they fit, the rest usually does.
  const order = [...new Set(shapes)].sort((a, b) => sizeOf(b) - sizeOf(a));
  return order.some((first) => {
    const rest = shapes.toSpliced(shapes.indexOf(first), 1);
    return SPOTS[first].some((spot) => (on.low & spot.low) === 0 && (on.high & spot.high) === 0 && playable(dropBits(on, spot), rest));
  });
}

/** Threes that can be played are compared before one is dealt: easy takes the one that closes most lines, medium the one with most places, hard the one with fewest. */
const LOOKED_AT: Record<Level, number> = { easy: 4, medium: 2, hard: 3 };
/** Threes drawn at most; then come small ones, which always fit. */
const DRAWN = 60;

/** The lines a piece could close right now. */
const closes = (on: Bits, shapeNo: number): number => Math.max(0, ...spotsFor(on, shapeNo).map((spot) => dropBits(on, spot).lines));
const places = (on: Bits, shapes: readonly number[]): number => shapes.reduce((sum, one) => sum + spotsFor(on, one).length, 0);

/** Three shapes for this tray, by number. */
export function dealShapes(on: Bits, level: Level, random: () => number): number[] {
  const found: number[][] = [];
  for (let i = 0; i < DRAWN && found.length < LOOKED_AT[level]; i++) {
    const three = Array.from({ length: HAND }, () => drawn(WEIGHT[level], random));
    if (playable(on, three)) found.push(three);
  }
  // A full line is gone at once, so every row has an empty cell, and three single ones always fit.
  if (found.length === 0) return [[1, 2, 0], [0, 0, 0]].find((three) => playable(on, three))!;
  const good = (three: number[]): number => (level === 'easy' ? Math.max(...three.map((one) => closes(on, one))) : level === 'medium' ? places(on, three) : -places(on, three));
  return found.toSorted((a, b) => good(b) - good(a))[0];
}
