// Where everything lies on the board, in widths of one point. The styles turn a width into pixels (`--c`), so the same
// numbers draw it on a phone and on a wide screen.
import { BAR, OFF, across, type Side } from '../../_lib/tawla/board';

export const FRAME = 0.26;
/** The drawer along each long side, for the checkers that are off. */
export const DRAWER = 0.54;
export const GAP = 0.64;
/** From one checker to the one on it, up to five; more of them stand closer. */
export const STEP = 0.86;
export const REACH = 1 + 4 * STEP;
/** Between the two rows of points, where the dice roll. */
export const MIDDLE = 1.5;

export const WIDTH = 12 + GAP + 2 * FRAME;
export const HEIGHT = 2 * (FRAME + DRAWER + REACH) + MIDDLE;

const TOP = FRAME + DRAWER;
const BOTTOM = HEIGHT - TOP;

/** The left edge of a point, counted by the reader's side: 1 to 12 below from right to left, 13 to 24 above and back. */
export function leftOf(point: number): number {
  const column = point <= 12 ? 12 - point : point - 13;
  return FRAME + column + (column > 5 ? GAP : 0);
}

export const isBelow = (point: number): boolean => point <= 12;

/** A point as the reader's side counts it. */
export const pointFor = (side: Side, point: number): number => (side === 0 || point === OFF || point === BAR ? point : across(point));

export interface Place {
  x: number;
  y: number;
}

/** How far apart the checkers of a stack lie. */
const spacing = (count: number, most: number, step: number): number => (count > most ? ((most - 1) * step) / (count - 1) : step);

/** The top left corner of a checker: `high` of `count` on a point of its own side. */
export function placeOf(side: Side, point: number, high: number, count: number): Place {
  if (point === OFF) return { x: FRAME + 6 + GAP + 0.1 + high * 0.385, y: side === 0 ? BOTTOM + 0.02 : FRAME + 0.02 };
  if (point === BAR) {
    const step = spacing(count, 4, 0.8);
    return { x: FRAME + 6 + GAP / 2 - 0.5, y: side === 0 ? HEIGHT / 2 + 0.85 + high * step : HEIGHT / 2 - 1.85 - high * step };
  }
  const shown = pointFor(side, point);
  const step = high * spacing(count, 5, STEP);
  return { x: leftOf(shown), y: isBelow(shown) ? BOTTOM - 1 - step : TOP + step };
}
