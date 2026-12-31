// What moves on a race board between one state and the next, and for how long.
// The rules answer at once; the board shows the shells, the die and every step,
// and nobody plays until it has caught up. No React and no browser.

import type { RaceState } from './raceText';
import { isBarsis } from './raceText';
import { PIECES, lostToSixes } from './ludo';

/** One throw of the shells: they tumble, then their name stands for a moment. */
export const THROW_MS = 1_450;
/** The die rolls, then its number stands for a moment; longer when it opens no move. */
export const DIE_MS = 850;
const NO_MOVE_MS = 450;
/** A third six passes the turn: long enough to read why. */
const SIXES_MS = 1_650;
/** A captured piece on its way back to where it started. */
export const FLIGHT_MS = 480;
/** The board is still for this long before anyone plays on. */
const REST_MS = 120;

export interface Walk {
  /** The piece, as seat * 4 + index. */
  piece: number;
  /** The positions it goes through, from where it stood. */
  path: number[];
  delay: number;
  ms: number;
}

/** What a state says, for telling a new one from the same one fetched again. */
export const raceKey = (state: RaceState): string => JSON.stringify([state.last, state.pieces, state.turn, state.phase]);

/** The throw a state has just shown: the mouths up of each, or the die. Null after a move and at the start. */
export function thrown(state: RaceState): number[] | null {
  if (isBarsis(state)) return state.last?.ups ?? null;
  return state.last && state.last.piece === null ? [state.last.roll] : null;
}

/** The throw that led from one state to the next, if one did. A second six that opens no move leaves the same state again. */
export function throwBetween(prev: RaceState, next: RaceState): number[] | null {
  const third = !isBarsis(next) && lostToSixes(next);
  const around = !third && JSON.stringify(prev.last) === JSON.stringify(next.last) && raceKey(prev) !== raceKey(next);
  return around ? null : thrown(next);
}

/** How long a walk of so many steps takes: each can be counted, and a long one is a run. */
export const walkMs = (steps: number): number => (steps <= 1 ? 280 : Math.min(steps * 115, 1_300));

const range = (from: number, to: number): number[] => Array.from({ length: to - from + 1 }, (_, i) => from + i);

/** Every piece that has to get from where it stood to where it stands now. */
export function walksBetween(prev: RaceState, next: RaceState): Walk[] {
  const event = next.last;
  if (!event || prev.players !== next.players) return [];
  const moved = next.pieces.flatMap((row, seat) =>
    row.flatMap((to, k) => {
      const from = prev.pieces[seat][k];
      return from === to ? [] : [{ piece: seat * PIECES + k, from, to }];
    }),
  );
  const mover = moved.find(({ piece, from, to }) => piece === event.piece && to > from);
  const walk = mover ? walkMs(mover.to - mover.from) : 0;
  return moved.map(({ piece, from, to }) => {
    if (piece === mover?.piece) return { piece, path: range(from, to), delay: 0, ms: walk };
    // Whoever is captured stands there until the other arrives.
    return { piece, path: [from, to], delay: walk, ms: FLIGHT_MS };
  });
}

/** How long the board needs for a new state before the next player acts. */
export function settleMs(prev: RaceState, next: RaceState): number {
  if (!next.last) return 0;
  const throws = throwBetween(prev, next);
  if (throws) {
    if (isBarsis(next)) return throws.length * THROW_MS;
    if (lostToSixes(next)) return DIE_MS + SIXES_MS;
    return DIE_MS + (next.phase === 'move' ? 0 : NO_MOVE_MS);
  }
  const ends = walksBetween(prev, next).map(({ delay, ms }) => delay + ms);
  return ends.length > 0 ? Math.max(...ends) + REST_MS : 0;
}

/** An online table moves on without waiting for the board, which never falls further behind than this. */
const MOST_WAITING = 3;

/** What the board shows, and what it still has to show. */
export interface Motion {
  /** What the board showed before, and what it is catching up with. */
  from: RaceState;
  to: RaceState;
  /** The board shows the newest state, and the next player may act. */
  settled: boolean;
  /** States and throws seen since the page opened. */
  count: number;
  throws: number;
  /** The newest state and its step, and the ones up to it that the board has yet to show. */
  newest: RaceState;
  step: unknown;
  waiting: RaceState[];
}

/** A board at rest. */
export const still = (state: RaceState, step: unknown): Motion => ({ from: state, to: state, settled: true, count: 0, throws: 0, newest: state, step, waiting: [] });

/** The board turns to its next state, past any that takes no time. */
function next(motion: Motion, [state, ...waiting]: RaceState[]): Motion {
  const shown = {
    ...motion,
    from: motion.to,
    to: state,
    settled: settleMs(motion.to, state) === 0,
    count: motion.count + 1,
    throws: motion.throws + (throwBetween(motion.to, state) ? 1 : 0),
    waiting,
  };
  return shown.settled && waiting.length > 0 ? next(shown, waiting) : shown;
}

/** A new state of the table: shown now, or after what the board is still showing. A new match waits for nothing. */
export function showState(motion: Motion, state: RaceState, step: unknown): Motion {
  const seen = { ...motion, newest: state, step };
  if (motion.settled || !state.last) return next(seen, [state]);
  return { ...seen, waiting: [...motion.waiting, state].slice(-MOST_WAITING) };
}

/** The board has shown its state, and goes on to the one waiting. */
export function settle(motion: Motion): Motion {
  if (motion.settled) return motion;
  return motion.waiting.length > 0 ? next(motion, motion.waiting) : { ...motion, settled: true };
}

/** The board jumps to the newest state. */
export function caughtUp(motion: Motion): Motion {
  if (motion.waiting.length === 0) return settle(motion);
  return { ...motion, from: motion.newest, to: motion.newest, settled: true, count: motion.count + 1, waiting: [] };
}
