// «لودو»: the rules, shared by the offline table and (as the PHP port in
// app/Support/Race/Ludo.php, pinned by tests/fixtures/ludo-parity.json) the
// online referee. Pure functions over a plain state; the die is an argument,
// so the server rolls it and tests can choose it.
//
// The board is the usual 15x15 cross: a 52-square track, four bases in the
// corners and a five-square home column per colour. A piece's position is
// counted from its own start square: -1 in base, 0..50 on the track, 51..55
// in its home column, 56 home. Colour c starts on track square 13c.

import type { LudoEvent, LudoView } from '@/Domain/cards/types';

export const TRACK = 52;
export const LAST_TRACK = 50;
export const HOME = 56;
export const PIECES = 4;
/** This many sixes in a row lose the turn, the last one unplayed. */
export const SIXES_LIMIT = 3;
/** Start squares and the four stars, where nobody is captured. */
export const SAFE_SQUARES = [0, 8, 13, 21, 26, 34, 39, 47];

export type { LudoEvent };
export type LudoState = LudoView;

export interface LudoMove {
  piece: number;
  index: number;
  from: number;
  to: number;
}

/** The colour a seat plays: two players sit opposite each other. */
export function colorOf(players: number, seat: number): number {
  return players === 2 ? seat * 2 : seat;
}

/** The track square a position stands on, or null off the track (base, home column, home). */
export function squareOf(color: number, position: number): number | null {
  return position < 0 || position > LAST_TRACK ? null : (color * 13 + position) % TRACK;
}

export function isSafe(square: number): boolean {
  return SAFE_SQUARES.includes(square);
}

export function createGame(players: number): LudoState {
  return {
    players,
    pieces: Array.from({ length: players }, () => Array(PIECES).fill(-1)),
    turn: 0,
    phase: 'roll',
    roll: null,
    sixes: 0,
    winner: null,
    last: null,
  };
}

/** How many of a seat's pieces stand on a track square. */
function standing(state: LudoState, seat: number, square: number): number {
  return state.pieces[seat].filter((position) => squareOf(colorOf(state.players, seat), position) === square).length;
}

/** Whether two pieces of one opponent guard a square: nobody else may land there, though everyone may pass. */
function guarded(state: LudoState, seat: number, square: number): boolean {
  return !isSafe(square) && state.pieces.some((_, other) => other !== seat && standing(state, other, square) > 1);
}

/** Where a piece at `from` lands with `roll`, or null when it cannot move. */
export function target(from: number, roll: number): number | null {
  if (from < 0) return roll === 6 ? 0 : null;
  return from + roll <= HOME ? from + roll : null;
}

/** The moves open to the seat on turn with the die it rolled; empty outside the move phase. */
export function legalMoves(state: LudoState): LudoMove[] {
  if (state.phase !== 'move' || state.roll === null) return [];
  const moves: LudoMove[] = [];
  state.pieces[state.turn].forEach((from, k) => {
    const to = target(from, state.roll as number);
    const square = to === null ? null : squareOf(colorOf(state.players, state.turn), to);
    if (to !== null && (square === null || !guarded(state, state.turn, square))) moves.push({ piece: state.turn * PIECES + k, index: 0, from, to });
  });
  return moves;
}

function nextTurn(state: LudoState, again: boolean): LudoState {
  return { ...state, turn: again ? state.turn : (state.turn + 1) % state.players, phase: 'roll', roll: null, sixes: again ? state.sixes : 0 };
}

/** Roll the die (1..6). With no move open the turn passes, unless it was a six; the third six in a row always passes it. */
export function roll(state: LudoState, value: number): LudoState {
  if (state.phase !== 'roll') throw new Error('not the time to roll');
  if (!Number.isInteger(value) || value < 1 || value > 6) throw new Error('a die shows 1 to 6');
  const rolled: LudoState = {
    ...state,
    phase: 'move',
    roll: value,
    sixes: value === 6 ? state.sixes + 1 : 0,
    last: { seat: state.turn, roll: value, piece: null, from: null, to: null, captured: [] },
  };
  if (rolled.sixes === SIXES_LIMIT) return nextTurn(rolled, false);
  return legalMoves(rolled).length > 0 ? rolled : nextTurn(rolled, value === 6);
}

/** Whether the last throw was somebody's third six in a row, which passed the turn unplayed. */
export function lostToSixes({ last, turn }: LudoState): boolean {
  return last !== null && last.roll === 6 && last.piece === null && last.seat !== turn;
}

/** Move one piece (seat * 4 + index) of the seat on turn by the die. */
export function move(state: LudoState, piece: number): LudoState {
  const chosen = legalMoves(state).find((m) => m.piece === piece);
  if (!chosen) throw new Error('illegal move');
  const seat = state.turn;
  const k = piece - seat * PIECES;
  const pieces = state.pieces.map((row) => [...row]);
  pieces[seat][k] = chosen.to;

  const captured: number[] = [];
  const square = squareOf(colorOf(state.players, seat), chosen.to);
  if (square !== null && !isSafe(square)) {
    pieces.forEach((row, other) => {
      if (other === seat) return;
      row.forEach((position, j) => {
        if (squareOf(colorOf(state.players, other), position) === square) {
          row[j] = -1;
          captured.push(other * PIECES + j);
        }
      });
    });
  }

  const last: LudoEvent = { seat, roll: state.roll as number, piece, from: chosen.from, to: chosen.to, captured };
  if (pieces[seat].every((position) => position === HOME)) {
    return { ...state, pieces, phase: 'over', roll: null, winner: seat, last };
  }
  return nextTurn({ ...state, pieces, last }, state.roll === 6);
}

/** Progress per seat: each piece's steps from base (home is 57). The table's points. */
export function totals(state: LudoState): number[] {
  return state.pieces.map((row) => row.reduce((sum, position) => sum + position + 1, 0));
}

// ***** the computer *****

/** Whether an opponent piece on the track could reach `square` with one die. */
function threatened(state: LudoState, seat: number, square: number): boolean {
  return state.pieces.some((row, other) => {
    if (other === seat) return false;
    const color = colorOf(state.players, other);
    return row.some((position) => {
      if (position < 0 || position > LAST_TRACK) return false;
      for (let d = 1; d <= 6; d++) {
        if (position + d <= LAST_TRACK && squareOf(color, position + d) === square) return true;
      }
      return false;
    });
  });
}

/**
 * The computer's move: finish a piece, capture, leave base, reach safety (a
 * safe square or its own piece), and stay out of reach, in that order of weight; further along breaks ties, then
 * the lowest piece. Integer scores, so the PHP port picks the same move.
 */
export function chooseMove(state: LudoState): LudoMove | null {
  const seat = state.turn;
  const color = colorOf(state.players, seat);
  let best: LudoMove | null = null;
  let bestScore = -Infinity;
  for (const m of legalMoves(state)) {
    const square = squareOf(color, m.to);
    let bonus = 0;
    if (m.to === HOME) bonus += 100;
    if (m.from < 0) bonus += 60;
    if (square !== null && !isSafe(square)) {
      const captures = state.pieces.some((_, other) => other !== seat && standing(state, other, square) > 0);
      if (captures) bonus += 80;
      else if (standing(state, seat, square) > 0) bonus += 30;
      else if (threatened(state, seat, square)) bonus -= 40;
    } else {
      bonus += 30;
    }
    const from = squareOf(color, m.from);
    if (from !== null && !isSafe(from) && standing(state, seat, from) === 1 && threatened(state, seat, from)) bonus += 20;
    const score = bonus * 100 + m.to;
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  return best;
}

// ***** the board *****

/** The 52 track squares as [row, col] on the 15x15 grid, clockwise from colour 0's start. */
export const TRACK_CELLS: [number, number][] = (() => {
  const cells: [number, number][] = [];
  const run = (points: [number, number][]) => cells.push(...points);
  const line = (r0: number, c0: number, dr: number, dc: number, n: number) => run(Array.from({ length: n }, (_, i) => [r0 + dr * i, c0 + dc * i] as [number, number]));
  line(6, 1, 0, 1, 5);
  line(5, 6, -1, 0, 6);
  run([[0, 7]]);
  line(0, 8, 1, 0, 6);
  line(6, 9, 0, 1, 6);
  run([[7, 14]]);
  line(8, 14, 0, -1, 6);
  line(9, 8, 1, 0, 6);
  run([[14, 7]]);
  line(14, 6, -1, 0, 6);
  line(8, 5, 0, -1, 6);
  run([[7, 0]]);
  run([[6, 0]]);
  return cells;
})();

/** The home column of a colour, five squares from the track inwards. */
export function homeColumn(color: number): [number, number][] {
  const steps: [number, number][] = [
    [7, 1],
    [1, 7],
    [7, 13],
    [13, 7],
  ];
  const [r, c] = steps[color];
  const dir: [number, number] = [
    [0, 1],
    [1, 0],
    [0, -1],
    [-1, 0],
  ][color] as [number, number];
  return Array.from({ length: 5 }, (_, i) => [r + dir[0] * i, c + dir[1] * i] as [number, number]);
}

/** The four base spots of a colour, in its corner. */
export function baseCells(color: number): [number, number][] {
  const [r, c] = [
    [1.5, 1.5],
    [1.5, 10.5],
    [10.5, 10.5],
    [10.5, 1.5],
  ][color];
  return [
    [r, c],
    [r, c + 2],
    [r + 2, c],
    [r + 2, c + 2],
  ];
}

/** Where a piece stands on the grid ([row, col], centre of the cell), for drawing. */
export function cellOf(color: number, k: number, position: number): [number, number] {
  if (position < 0) return baseCells(color)[k];
  if (position === HOME) {
    const offsets: [number, number][] = [
      [7, 6.3],
      [6.3, 7],
      [7, 7.7],
      [7.7, 7],
    ];
    return offsets[color];
  }
  if (position > LAST_TRACK) return homeColumn(color)[position - LAST_TRACK - 1];
  return TRACK_CELLS[(color * 13 + position) % TRACK];
}
