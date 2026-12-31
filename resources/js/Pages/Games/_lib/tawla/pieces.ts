import { BAR, CHECKERS, OFF, across, caughtBy, other, type Board, type Move, type Side } from './board';

/** One of the thirty, from the start of a game to its end: it slides from where it was to where it is. */
export interface Piece {
  id: number;
  side: Side;
  /** Counted by its own side, as in `Board`. */
  point: number;
  /** When it came there: whoever came last stands on top, and leaves first. */
  since: number;
}

/** The pieces of a board nobody has seen being played: whoever is held was there first. */
export function piecesOf({ at, held }: Board): Piece[] {
  return ([0, 1] as const).flatMap((side) => {
    const points = at[side].flatMap((count, point) => Array<number>(count).fill(point));
    return points.map((point, i) => ({ id: side * CHECKERS + i, side, point, since: held[side].includes(point) ? -2 * CHECKERS : i - CHECKERS }));
  });
}

const topOf = (pieces: readonly Piece[], side: Side, point: number): Piece =>
  pieces.filter((piece) => piece.side === side && piece.point === point).reduce((top, piece) => (piece.since > top.since ? piece : top));

/** The pieces after a move on `board`, the board before it. `now` is a number that only grows. */
export function piecesMoved(pieces: readonly Piece[], board: Board, side: Side, { from, to }: Move, now: number): Piece[] {
  const mover = topOf(pieces, side, from).id;
  const foe = other(side);
  const hit = caughtBy(board, side, to) === 'hit' ? topOf(pieces, foe, across(to)).id : null;
  return pieces.map((piece) => {
    if (piece.id === mover) return { ...piece, point: to, since: now };
    return piece.id === hit ? { ...piece, point: BAR, since: now } : piece;
  });
}

/** How high each piece stands on its point, from the wood up. Whoever is held is under the others. */
export function heights(pieces: readonly Piece[]): Map<number, number> {
  const key = ({ side, point }: Piece): string => (point === OFF || point === BAR ? `${side}:${point}` : `${side === 0 ? point : across(point)}`);
  const stacks = new Map<string, Piece[]>();
  for (const piece of pieces) stacks.set(key(piece), [...(stacks.get(key(piece)) ?? []), piece]);
  const high = new Map<number, number>();
  for (const stack of stacks.values()) stack.sort((a, b) => a.since - b.since).forEach((piece, i) => high.set(piece.id, i));
  return high;
}
