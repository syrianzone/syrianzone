// The board of «طاولة الزهر» and what may be done on it, for both games played on it in Syria: «المحبوسة», where a
// checker alone is held under the rival's, and «الفرنجية», where it is hit and starts again.
//
// Each side counts the points from its own end: 24 is the farthest from home, 6 to 1 are home, 0 is off the board and
// 25 is where a hit checker waits. The same point is `25 - point` for the other side.

export type Side = 0 | 1;
export type Kind = 'mahbouseh' | 'franjieh';

export const CHECKERS = 15;
export const OFF = 0;
export const BAR = 25;
export const START = 24;
const HOME = 6;

export interface Board {
  kind: Kind;
  /** How many checkers each side has on each of its points, from `OFF` to `BAR`. */
  at: readonly [readonly number[], readonly number[]];
  /** The points where a checker of that side is held under the rival's, counted by the side that is held. */
  held: readonly [readonly number[], readonly number[]];
}

export interface Move {
  from: number;
  to: number;
  die: number;
}

export const other = (side: Side): Side => (side === 0 ? 1 : 0);
export const across = (point: number): number => BAR - point;

const SETUP: Record<Kind, readonly (readonly [point: number, count: number])[]> = {
  mahbouseh: [[START, CHECKERS]],
  franjieh: [[24, 2], [13, 5], [8, 3], [6, 5]],
};

export function newBoard(kind: Kind): Board {
  const side = (): number[] => {
    const at = Array<number>(BAR + 1).fill(0);
    for (const [point, count] of SETUP[kind]) at[point] = count;
    return at;
  };
  return { kind, at: [side(), side()], held: [[], []] };
}

/** How many of a side stand on a point the other side counts. */
const rivals = (board: Board, side: Side, point: number): number => board.at[other(side)][across(point)];

const isHeld = (board: Board, side: Side, point: number): boolean => board.held[side].includes(point);

/** Whether a side may land on one of its points from 24 to 1. */
export function isOpen(board: Board, side: Side, point: number): boolean {
  // Whoever holds a checker down has the point, even alone.
  return !isHeld(board, side, point) && rivals(board, side, point) <= 1;
}

/** The farthest point from home a side still has a checker on. */
export function farthest(board: Board, side: Side): number {
  const at = board.at[side];
  let point = BAR;
  while (point > OFF && at[point] === 0) point -= 1;
  return point;
}

/** Everybody is home, and nobody is held there: the checkers may leave. */
export const mayLeave = (board: Board, side: Side): boolean => farthest(board, side) <= HOME && board.held[side].length === 0;

/** Where a die takes a checker, or null when it may not go. */
export function landing(board: Board, side: Side, from: number, die: number): number | null {
  const at = board.at[side];
  if (!at[from] || from === OFF || isHeld(board, side, from)) return null;
  // Whoever was hit comes in before anything else moves.
  if (at[BAR] > 0 && from !== BAR) return null;
  const to = from - die;
  if (to > OFF) return isOpen(board, side, to) ? to : null;
  if (!mayLeave(board, side)) return null;
  // A die that is too large takes the farthest one off.
  return to === OFF || from === farthest(board, side) ? OFF : null;
}

const plus = (at: readonly number[], point: number, by: number): number[] => at.map((count, i) => (i === point ? count + by : count));
const pair = <T>(side: Side, mine: T, theirs: T): [T, T] => (side === 0 ? [mine, theirs] : [theirs, mine]);

/** What a move does to a rival standing alone where it lands. */
export type Caught = 'held' | 'hit' | null;

export function caughtBy(board: Board, side: Side, to: number): Caught {
  if (to === OFF || rivals(board, side, to) !== 1 || isHeld(board, other(side), across(to))) return null;
  return board.kind === 'mahbouseh' ? 'held' : 'hit';
}

/** The board after a move that `landing` allows. */
export function moved(board: Board, side: Side, { from, to }: Pick<Move, 'from' | 'to'>): Board {
  const foe = other(side);
  const mine = plus(plus(board.at[side], from, -1), to, 1);
  let theirs = board.at[foe];
  let heldFoe = board.held[foe];
  // The last one to leave lets go of whoever was under it.
  if (mine[from] === 0) heldFoe = heldFoe.filter((point) => point !== across(from));
  const caught = caughtBy(board, side, to);
  if (caught === 'held') heldFoe = [...heldFoe, across(to)];
  if (caught === 'hit') theirs = plus(plus(theirs, across(to), -1), BAR, 1);
  return { kind: board.kind, at: pair(side, mine, theirs), held: pair(side, board.held[side], heldFoe) };
}

/** «مسك الحجر»: the last checker of a side is held where all of them started. */
const motherHeld = (board: Board, side: Side): boolean => board.kind === 'mahbouseh' && isHeld(board, side, START);

export interface Won {
  by: Side;
  /** Two when the other side has not taken a single checker off («مارس»), or lost its last one at the start. */
  points: 1 | 2;
  how: 'off' | 'mars' | 'mother';
}

export function wonBy(board: Board): Won | null {
  for (const by of [0, 1] as const) {
    if (motherHeld(board, other(by))) return { by, points: 2, how: 'mother' };
    if (board.at[by][OFF] === CHECKERS) return board.at[other(by)][OFF] === 0 ? { by, points: 2, how: 'mars' } : { by, points: 1, how: 'off' };
  }
  return null;
}

/** What two dice give: the same number twice is played four times. */
export const playsOf = ([a, b]: readonly [number, number]): number[] => (a === b ? [a, a, a, a] : [a, b]);

/** The dice left when one of them is played. */
export function without(dice: readonly number[], die: number): number[] {
  const at = dice.indexOf(die);
  return dice.filter((_, i) => i !== at);
}

/** What one step can do: every move of one die. */
function steps(board: Board, side: Side, dice: readonly number[]): Move[] {
  const found: Move[] = [];
  for (const die of new Set(dice)) {
    for (let from = BAR; from > OFF; from -= 1) {
      const to = landing(board, side, from, die);
      if (to !== null) found.push({ from, to, die });
    }
  }
  return found;
}

/** How many of these dice can be played one after the other. A game that is won leaves none unplayed. */
function longest(board: Board, side: Side, dice: readonly number[]): number {
  if (dice.length === 0) return 0;
  let best = 0;
  for (const move of steps(board, side, dice)) {
    const next = moved(board, side, move);
    const length = wonBy(next) ? dice.length : 1 + longest(next, side, without(dice, move.die));
    if (length === dice.length) return length;
    best = Math.max(best, length);
  }
  return best;
}

/**
 * What may be played now. Both dice are played when there is any way to, so a move that leaves the other die without
 * one is not offered while another does not; when only one of the two can be played, it is the larger.
 */
export function movesFor(board: Board, side: Side, dice: readonly number[]): Move[] {
  if (dice.length === 0 || wonBy(board)) return [];
  const all = steps(board, side, dice);
  if (dice.length === 1 || all.length === 0) return all;
  const lengths = all.map((move) => {
    const next = moved(board, side, move);
    return wonBy(next) ? dice.length : 1 + longest(next, side, without(dice, move.die));
  });
  const best = Math.max(...lengths);
  const kept = all.filter((_, i) => lengths[i] === best);
  if (best > 1 || dice[0] === dice[1]) return kept;
  const largest = Math.max(...kept.map(({ die }) => die));
  return kept.filter(({ die }) => die === largest);
}

/** Nobody can play whatever is thrown: each side holds the other, and neither can let go. */
export const isLocked = (board: Board): boolean => ([0, 1] as const).every((side) => steps(board, side, [1, 2, 3, 4, 5, 6]).length === 0);

/** What is left to walk until everyone is off. */
export const pips = (board: Board, side: Side): number => board.at[side].reduce((sum, count, point) => sum + count * point, 0);

/** One checker walked by several dice: where it can end, and the moves that take it there. */
export interface Walk {
  to: number;
  moves: readonly Move[];
}

/** Everywhere the checker on a point can go this turn. Of two ways to a point, the one that catches somebody is taken. */
export function walksFrom(board: Board, side: Side, dice: readonly number[], from: number): Walk[] {
  const found = new Map<number, { walk: Walk; caught: number }>();
  const walk = (now: Board, left: readonly number[], at: number, moves: readonly Move[], caught: number): void => {
    for (const move of movesFor(now, side, left)) {
      if (move.from !== at) continue;
      const path = [...moves, move];
      const catches = caught + (caughtBy(now, side, move.to) ? 1 : 0);
      const known = found.get(move.to);
      if (!known || path.length < known.walk.moves.length || (path.length === known.walk.moves.length && catches > known.caught)) {
        found.set(move.to, { walk: { to: move.to, moves: path }, caught: catches });
      }
      const next = moved(now, side, move);
      if (move.to !== OFF && !wonBy(next)) walk(next, without(left, move.die), move.to, path, catches);
    }
  };
  walk(board, dice, from, [], 0);
  return [...found.values()].map((one) => one.walk);
}

/** Two boards that look the same have the same name. */
export const nameOf = ({ at, held }: Board): string => `${at[0].join()}/${at[1].join()}/${held[0].join()}/${held[1].join()}`;

/** A whole turn: the moves, and the board they leave. */
export interface Turn {
  moves: readonly Move[];
  board: Board;
}

interface Open extends Turn {
  dice: readonly number[];
}

/** One more die played, in every way there is. Boards that look the same are kept once. */
function further(open: readonly Open[], side: Side): Open[] {
  const next = new Map<string, Open>();
  for (const { board, moves, dice } of open) {
    if (wonBy(board)) continue;
    for (const move of steps(board, side, dice)) {
      const after = moved(board, side, move);
      const rest = without(dice, move.die);
      const name = `${nameOf(after)}/${rest.join()}`;
      if (!next.has(name)) next.set(name, { moves: [...moves, move], board: after, dice: rest });
    }
  }
  return [...next.values()];
}

/** Every board a side can leave behind with these dice, each once. Empty when nothing can be played. */
export function turnsFor(board: Board, side: Side, dice: readonly number[]): Turn[] {
  const won: Open[] = [];
  let last: Open[] = [];
  let open: Open[] = [{ moves: [], board, dice }];
  while (open.length > 0) {
    open = further(open, side);
    if (open.length > 0) last = open;
    won.push(...open.filter((turn) => wonBy(turn.board)));
  }
  // One die played of two that differ: the larger, when it can be.
  const largest = Math.max(...last.map(({ moves }) => moves[0].die));
  const full = last[0]?.moves.length === 1 && dice.length > 1 ? last.filter(({ moves }) => moves[0].die === largest) : last;
  // A game that is won is a whole turn, however many dice are left, and leaves no other that plays fewer than all.
  const whole = last[0]?.moves.length === dice.length;
  return [...new Set(won.length === 0 || whole ? [...won, ...full] : won)].map(({ moves, board: after }) => ({ moves, board: after }));
}
