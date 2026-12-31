// Where a piece of «برسيس» or «لودو» stands on the drawn board, for whoever is
// looking at it: every reader's own side is at the bottom right. No React.

import { KITCHEN, gridOf, squareOf } from './barsis';
import { HOME, cellOf } from './ludo';

/** A point on the board, as fractions of its width and its height. */
export interface Spot {
  x: number;
  y: number;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

// ***** the cloth of «برسيس» *****

/** Squares in an arm, and lines of them across it. */
const ARM = 8;
const LINES = 3;
/** The middle lines are wider and the side arms taller, so the cloth fills a phone held upright. */
const MIDDLE_W = 1.8;
const SIDE_H = 1.5;
/** The hem around the cloth, where the fringe hangs. */
export const HEM = 0.45;

/** The cloth's size in its own units: a square of a side arm is one unit wide, one of an upright arm one unit tall. */
export const CLOTH = { w: 2 * (HEM + ARM) + LINES * MIDDLE_W, h: 2 * (HEM + ARM) + LINES * SIDE_H };

/** The start of grid line `i` (0 to 19), with the lines through the kitchen stretched. */
function edge(i: number, middle: number): number {
  const inside = Math.min(Math.max(i - ARM, 0), LINES);
  return HEM + i + inside * (middle - 1);
}

/** The square at [row, col] of the 19x19 grid, in the cloth's units. */
export function clothBox(row: number, col: number): Box {
  const [x, y] = [edge(col, MIDDLE_W), edge(row, SIDE_H)];
  return { x, y, w: edge(col + 1, MIDDLE_W) - x, h: edge(row + 1, SIDE_H) - y };
}

const spotIn = (x: number, y: number): Spot => ({ x: x / CLOTH.w, y: y / CLOTH.h });

/** Whether an arm's own corner is on the right, and at the bottom: 0 bottom right, then anticlockwise. */
const RIGHT = [true, true, false, false];
const BOTTOM = [true, false, false, true];

/** Beside the cloth: four pieces in a row at the foot of the arm's corner, under the middle of its player's plate. */
function yardSpot(arm: number, k: number): Spot {
  const x = RIGHT[arm] ? edge(ARM + LINES, MIDDLE_W) + ARM * 0.28 : HEM + ARM * 0.12;
  const y = BOTTOM[arm] ? edge(ARM + LINES, SIDE_H) + ARM * 0.98 : HEM + ARM * 0.92;
  return spotIn(x + ARM * 0.2 * k, y);
}

/** In the kitchen: a row along the side each arm comes from. */
function kitchenSpot(arm: number, k: number): Spot {
  const along = k - 1.5;
  const [cx, cy] = [CLOTH.w / 2, CLOTH.h / 2];
  if (arm % 2 === 0) return spotIn(cx + along * 0.9, cy + (arm === 0 ? 1.75 : -1.05));
  return spotIn(cx + (arm === 1 ? 2.1 : -2.1), cy + 0.35 + along * 0.62);
}

/** Where a piece stands. `arm` is counted from the reader's: 0 at the bottom, then anticlockwise. */
export function clothSpot(arm: number, k: number, position: number): Spot {
  if (position < 0) return yardSpot(arm, k);
  const square = position >= KITCHEN ? null : squareOf(arm, position);
  if (!square) return kitchenSpot(arm, k);
  const { x, y, w, h } = clothBox(...gridOf(square));
  return spotIn(x + w / 2, y + h / 2);
}

// ***** the window of «لودو» *****

/** Squares along a side of the board. */
export const GLASS = 15;

/** A cell after the board is turned clockwise by quarter turns. */
export function turned([row, col]: readonly [number, number], turns: number): [number, number] {
  let cell: [number, number] = [row, col];
  for (let i = 0; i < turns; i++) cell = [cell[1], GLASS - 1 - cell[0]];
  return cell;
}

/** The quarter turns that bring a colour's corner to the bottom right. */
export const turnsFor = (color: number): number => (2 - color + 4) % 4;

/** Where a piece stands. */
export function glassSpot(color: number, k: number, position: number, turns: number): Spot {
  const [row, col] = cellOf(color, k, position);
  // Pieces that are home stand side by side along their edge of the middle.
  const along = position === HOME ? (k - 1.5) * 0.46 : 0;
  const cell: [number, number] = color % 2 === 0 ? [row + along, col] : [row, col + along];
  const [r, c] = turned(cell, turns);
  return { x: (c + 0.5) / GLASS, y: (r + 0.5) / GLASS };
}
