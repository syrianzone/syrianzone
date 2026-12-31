// A race board as one of its players sees it: who sits in which corner, which
// set of pieces each has, and where a piece stands. No React and no browser.

import type { RaceGameSlug } from '@/Domain/cards/types';
import { KITCHEN, armOf } from './barsis';
import { HOME, PIECES, colorOf } from './ludo';
import { clothSpot, glassSpot, turnsFor, type Spot } from './racePlan';
import { isBarsis, type RaceState } from './raceText';

export interface RaceView {
  /** The set of pieces a seat plays: its arm of the cloth, or its colour. */
  look: (seat: number) => number;
  /** The corner a seat has: 0 bottom right for the viewer, then anticlockwise. */
  corner: (seat: number) => number;
  /** Where a seat's piece `k` stands at `position`. */
  spot: (seat: number, k: number, position: number) => Spot;
}

export function raceView(game: RaceGameSlug, players: number, viewer: number): RaceView {
  if (game === 'barsis') {
    const corner = (seat: number): number => (armOf(players, seat) - armOf(players, viewer) + 4) % 4;
    return { look: (seat) => armOf(players, seat), corner, spot: (seat, k, position) => clothSpot(corner(seat), k, position) };
  }
  const mine = colorOf(players, viewer);
  const turns = turnsFor(mine);
  return {
    look: (seat) => colorOf(players, seat),
    corner: (seat) => (mine - colorOf(players, seat) + 4) % 4,
    spot: (seat, k, position) => glassSpot(colorOf(players, seat), k, position, turns),
  };
}

/** The last position of a piece: in the kitchen, or in the middle. */
export const goalOf = (state: RaceState): number => (isBarsis(state) ? KITCHEN : HOME);

/** How much of the way a seat's four pieces have done together, 0 to 1. */
export const progressOf = (state: RaceState, seat: number): number =>
  state.pieces[seat].reduce((sum, position) => sum + position + 1, 0) / (PIECES * (goalOf(state) + 1));

/** Pieces sharing a place stand beside each other: how far piece `i` of `count` is from the middle, in piece widths. */
export function crowdOffset(i: number, count: number): Spot {
  if (count === 1) return { x: 0, y: 0 };
  if (count === 2) return { x: i === 0 ? -0.26 : 0.26, y: i === 0 ? -0.05 : 0.05 };
  const row = Math.floor(i / 2);
  const rows = Math.ceil(count / 2);
  return { x: (i % 2 === 0 ? -0.28 : 0.28) + (row % 2) * 0.08, y: (row - (rows - 1) / 2) * 0.42 };
}
