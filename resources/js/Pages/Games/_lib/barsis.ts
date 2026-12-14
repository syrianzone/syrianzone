// «برسيس»: the rules, shared by the offline table and (as the PHP port in
// app/Support/Race/Barsis.php, pinned by tests/fixtures/barsis-parity.json)
// the online referee. Pure functions over a plain state; the shells are an
// argument, so the server throws them and tests can choose them.
//
// The board is a cross of four arms, each three columns by eight squares,
// around the kitchen (المطبخ) in the middle. Every piece enters from the
// kitchen down the middle of its own arm, goes once round all four arms
// anticlockwise, and comes back up the same middle column into the kitchen:
// 83 steps. A position counts those steps: -1 off the board, 0..82 on the
// way, 83 in the kitchen. Positions 7..75 are the shared ring; the middle
// column's inner squares belong to their arm's owner alone.
//
// Six cowries are thrown and the mouths facing up decide the move. Two to four
// mouths move that many. The others give another throw: شكّة (none, 6), دست
// (one, 10 and a خال), بنج (five, 25 and a خال) and بارا (six, 12). A خال is
// one step, and the only way to bring a piece onto the board.

import type { BarsisEvent, BarsisView } from '@/Domain/cards/types';

export const KITCHEN = 83;
export const RING_FIRST = 7;
export const RING_LAST = 75;
export const PIECES = 4;
export const SHELLS = 6;
export const MAX_THROWS = 12;
/** Steps per number of mouths up. */
export const THROW_STEPS = [6, 10, 2, 3, 4, 25, 12];
export const THROW_NAMES = ['شكّة', 'دست', 'دواق', 'ثلاثة', 'أربعة', 'بنج', 'بارا'];
/** The خال, worth one step, always comes as a pool value of 1 (no throw is worth 1). */
export const KHAL = 1;
/** Every value a turn can carry, for the computer's sense of danger. */
const REACH = [1, 2, 3, 4, 6, 10, 12, 25];

/** Whether a throw (mouths up) gives another throw. */
export function throwsAgain(up: number): boolean {
  return up === 0 || up === 1 || up === 5 || up === 6;
}

/** Whether a throw comes with a خال. */
export function hasKhal(up: number): boolean {
  return up === 1 || up === 5;
}

export type { BarsisEvent };
export type BarsisState = BarsisView;

export interface BarsisMove {
  piece: number;
  index: number;
  value: number;
  from: number;
  to: number;
}

/** The arm a seat plays from: two players sit opposite each other. */
export function armOf(players: number, seat: number): number {
  return players === 2 ? seat * 2 : seat;
}

/** The sides: partners facing each other with four players, each alone with two. */
export function units(players: number): number[][] {
  return players === 4 ? [[0, 2], [1, 3]] : [[0], [1]];
}

export function unitOf(players: number, seat: number): number {
  return players === 4 ? seat % 2 : seat;
}

/** A square as [arm, column 0..2, row 0..7 from the kitchen outwards]. */
export type Square = [number, number, number];

/** The square a piece of `arm` stands on at `position`, or null off the board or in the kitchen. */
export function squareOf(arm: number, position: number): Square | null {
  if (position < 0 || position >= KITCHEN) return null;
  if (position <= 7) return [arm, 1, position];
  if (position <= 15) return [arm, 2, 15 - position];
  if (position <= 66) {
    const j = Math.floor((position - 16) / 17);
    const i = (position - 16) % 17;
    const a = (arm + 1 + j) % 4;
    if (i < 8) return [a, 0, i];
    if (i === 8) return [a, 1, 7];
    return [a, 2, 16 - i];
  }
  if (position <= 74) return [arm, 0, position - 67];
  if (position === 75) return [arm, 1, 7];
  return [arm, 1, 82 - position];
}

/** The eight شيرة squares, marked ✕: the fourth square from the end of both outer columns. */
export function isSafe(square: Square): boolean {
  return square[1] !== 1 && square[2] === 4;
}

function same(a: Square | null, b: Square | null): boolean {
  return a !== null && b !== null && a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
}

export function createGame(players: number): BarsisState {
  return {
    players,
    pieces: Array.from({ length: players }, () => Array(PIECES).fill(-1)),
    turn: 0,
    phase: 'roll',
    throws: [],
    pool: [],
    winner: null,
    last: null,
  };
}

/** The seats whose pieces the seat on turn moves: its own, then its partner's once its own are home. */
function movers(state: BarsisState): number[] {
  const seat = state.turn;
  if (state.pieces[seat].some((p) => p !== KITCHEN)) return [seat];
  return state.players === 4 ? [(seat + 2) % 4] : [];
}

/** Opponent pieces standing on `square`. */
function opponentsOn(state: BarsisState, seat: number, square: Square): number[] {
  const found: number[] = [];
  state.pieces.forEach((row, other) => {
    if (unitOf(state.players, other) === unitOf(state.players, seat)) return;
    row.forEach((position, k) => {
      if (same(squareOf(armOf(state.players, other), position), square)) found.push(other * PIECES + k);
    });
  });
  return found;
}

/** Where `value` takes a piece of `owner` at `from`, or null when it cannot go. */
function destination(state: BarsisState, owner: number, from: number, value: number): number | null {
  if (from === KITCHEN) return null;
  if (from < 0) return value === KHAL ? 0 : null;
  const to = from + value;
  if (to > KITCHEN) return null;
  const square = squareOf(armOf(state.players, owner), to);
  if (square && isSafe(square) && opponentsOn(state, owner, square).length > 0) return null;
  return to;
}

/** Every (piece, pool value) the seat on turn may play; empty outside the move phase. */
export function legalMoves(state: BarsisState): BarsisMove[] {
  if (state.phase !== 'move') return [];
  const moves: BarsisMove[] = [];
  const seen = new Set<number>();
  state.pool.forEach((value, index) => {
    if (seen.has(value)) return;
    seen.add(value);
    for (const owner of movers(state)) {
      state.pieces[owner].forEach((from, k) => {
        const to = destination(state, owner, from, value);
        if (to !== null) moves.push({ piece: owner * PIECES + k, index, value, from, to });
      });
    }
  });
  return moves;
}

function endTurn(state: BarsisState): BarsisState {
  return { ...state, turn: (state.turn + 1) % state.players, phase: 'roll', pool: [] };
}

/** Pass the turn on when nothing in the pool can move. */
function settle(state: BarsisState): BarsisState {
  if (state.phase === 'move' && legalMoves(state).length === 0) return endTurn(state);
  return state;
}

/**
 * Throw the shells: `ups` is the mouths up of each throw, in order, the last
 * one a 2, 3 or 4 (or the MAX_THROWS-th). The server draws them.
 */
export function roll(state: BarsisState, ups: number[]): BarsisState {
  if (state.phase !== 'roll') throw new Error('not the time to throw');
  if (ups.length === 0 || ups.length > MAX_THROWS) throw new Error('bad throws');
  ups.forEach((up, i) => {
    if (!Number.isInteger(up) || up < 0 || up > SHELLS) throw new Error('bad throw');
    const last = i === ups.length - 1;
    if (last !== (!throwsAgain(up) || i === MAX_THROWS - 1)) throw new Error('bad throw sequence');
  });
  const pool: number[] = [];
  for (const up of ups) {
    pool.push(THROW_STEPS[up]);
    if (hasKhal(up)) pool.push(KHAL);
  }
  return settle({ ...state, phase: 'move', throws: [...ups], pool, last: { seat: state.turn, ups: [...ups] } });
}

/** Mouths up for one throw from six fair shells. `random` returns 0 <= x < 1. */
export function drawThrows(random: () => number): number[] {
  const ups: number[] = [];
  do {
    let up = 0;
    for (let i = 0; i < SHELLS; i++) up += random() < 0.5 ? 1 : 0;
    ups.push(up);
  } while (throwsAgain(ups[ups.length - 1]) && ups.length < MAX_THROWS);
  return ups;
}

/** Move one piece (seat * 4 + index) by the pool value at `index`. */
export function move(state: BarsisState, piece: number, index: number): BarsisState {
  const value = state.pool[index];
  const owner = Math.floor(piece / PIECES);
  const k = piece % PIECES;
  if (value === undefined || state.phase !== 'move' || !movers(state).includes(owner) || k < 0 || piece < 0) throw new Error('illegal move');
  const from = state.pieces[owner]?.[k];
  const to = from === undefined ? null : destination(state, owner, from, value);
  if (to === null) throw new Error('illegal move');

  const pieces = state.pieces.map((row) => [...row]);
  pieces[owner][k] = to;
  const square = squareOf(armOf(state.players, owner), to);
  const captured = square && !isSafe(square) && to >= RING_FIRST && to <= RING_LAST ? opponentsOn(state, owner, square) : [];
  for (const id of captured) pieces[Math.floor(id / PIECES)][id % PIECES] = -1;

  const pool = state.pool.filter((_, i) => i !== index);
  const last: BarsisEvent = { seat: state.turn, piece, value, from, to, captured };
  const side = units(state.players)[unitOf(state.players, owner)];
  if (side.every((seat) => pieces[seat].every((p) => p === KITCHEN))) {
    return { ...state, pieces, pool: [], phase: 'over', winner: unitOf(state.players, owner), last };
  }
  const next = { ...state, pieces, pool, last };
  return pool.length === 0 ? endTurn(next) : settle(next);
}

/** Progress per side: each piece's steps from off the board (the kitchen is 84). The table's points. */
export function totals(state: BarsisState): number[] {
  return units(state.players).map((side) => side.reduce((sum, seat) => sum + state.pieces[seat].reduce((s, p) => s + p + 1, 0), 0));
}

// ***** the computer *****

/** Whether an opponent piece could reach `square` with a single value. */
function threatened(state: BarsisState, owner: number, square: Square): boolean {
  return state.pieces.some((row, other) => {
    if (unitOf(state.players, other) === unitOf(state.players, owner)) return false;
    const arm = armOf(state.players, other);
    return row.some((position) => position >= 0 && position < KITCHEN && REACH.some((d) => position + d <= RING_LAST && same(squareOf(arm, position + d), square)));
  });
}

/**
 * The computer's move: reach the kitchen, capture, enter a piece, stand safe,
 * keep out of reach, in that order of weight; further along breaks ties, then
 * the first option. Integer scores, so the PHP port picks the same move.
 */
export function chooseMove(state: BarsisState): BarsisMove | null {
  let best: BarsisMove | null = null;
  let bestScore = -Infinity;
  for (const m of legalMoves(state)) {
    const owner = Math.floor(m.piece / PIECES);
    const arm = armOf(state.players, owner);
    const square = squareOf(arm, m.to);
    let bonus = 0;
    if (m.to === KITCHEN) bonus += 100;
    if (m.from < 0) bonus += 60;
    if (square === null || m.to < RING_FIRST || m.to > RING_LAST || isSafe(square)) {
      bonus += 30;
    } else if (opponentsOn(state, owner, square).length > 0) {
      bonus += 80;
    } else if (threatened(state, owner, square)) {
      bonus -= 40;
    }
    const at = squareOf(arm, m.from);
    if (at && m.from >= RING_FIRST && m.from <= RING_LAST && !isSafe(at) && threatened(state, owner, at)) bonus += 20;
    const score = bonus * 100 + m.to;
    if (score > bestScore) {
      bestScore = score;
      best = m;
    }
  }
  return best;
}

// ***** the board *****

/** A square on the 19x19 grid as [row, col]: arm 0 south, then east, north and west (anticlockwise). */
export function gridOf([arm, c, r]: Square): [number, number] {
  switch (arm) {
    case 0:
      return [11 + r, 8 + c];
    case 1:
      return [10 - c, 11 + r];
    case 2:
      return [7 - r, 10 - c];
    default:
      return [8 + c, 7 - r];
  }
}
