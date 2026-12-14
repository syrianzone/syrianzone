// «شطرنج»: the computer opponent. No React.
//
// chess.js lists the root moves (so the computer only ever plays what the
// board allows); below the root the search runs on its own small 0x88 board,
// because chess.js builds SAN and FEN for every move it lists, which is far
// too slow for a search. Alpha-beta with a capture-only quiescence search,
// material and piece-square tables. The hard level answers in well under a
// second in a middlegame.

import { Chess } from 'chess.js';
import { uciOf } from './chess';

export type Level = 'easy' | 'medium' | 'hard';

// Pieces: 1 pawn, 2 knight, 3 bishop, 4 rook, 5 queen, 6 king; negative for black.
const P = 1;
const N = 2;
const B = 3;
const R = 4;
const Q = 5;
const K = 6;

const VALUE = [0, 100, 320, 330, 500, 900, 0];
const LETTER: Record<string, number> = { p: P, n: N, b: B, r: R, q: Q, k: K };
const PROMO_LETTER = ['', '', 'n', 'b', 'r', 'q'];

// Piece-square tables from white's side, rank 8 first (index = row * 8 + file).
const PST: number[][] = [
  [],
  [
    0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5, 0,
    0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0,
  ],
  [
    -50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20,
    20, 15, 5, -30, -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40,
    -30, -30, -30, -30, -40, -50,
  ],
  [
    -20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5,
    5, -10, -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10,
    -10, -10, -10, -20,
  ],
  [
    0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0,
    0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0,
  ],
  [
    -20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5, 0,
    0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20,
  ],
  [
    -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30,
    -30, -40, -40, -50, -50, -40, -40, -30, -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10,
    20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20,
  ],
];

const KNIGHT = [33, 31, 18, 14, -33, -31, -18, -14];
const KING = [1, -1, 16, -16, 17, 15, -17, -15];
const DIAGONAL = [17, 15, -17, -15];
const STRAIGHT = [1, -1, 16, -16];

const MATE = 100_000;

/** A position on a 0x88 board (square = rank * 16 + file, a1 = 0). */
interface Pos {
  board: Int8Array;
  /** 1 for white to move, -1 for black. */
  side: 1 | -1;
  /** Castling rights: 1 K, 2 Q, 4 k, 8 q. */
  castle: number;
  /** The en passant target square, or -1. */
  ep: number;
}

/** A move: from, to, the promotion piece (0 for none) and a flag. */
interface Mv {
  from: number;
  to: number;
  promo: number;
  flag: 0 | 1 | 2 | 3; // 0 plain, 1 double pawn push, 2 en passant, 3 castling
  captured: number;
}

function parseFen(fen: string): Pos {
  const [placement, turn, castling, ep] = fen.split(' ');
  const board = new Int8Array(128);
  placement.split('/').forEach((row, i) => {
    let file = 0;
    for (const char of row) {
      if (char >= '1' && char <= '8') {
        file += Number(char);
        continue;
      }
      const piece = LETTER[char.toLowerCase()];
      board[(7 - i) * 16 + file] = char === char.toUpperCase() ? piece : -piece;
      file++;
    }
  });
  let rights = 0;
  if (castling.includes('K')) rights |= 1;
  if (castling.includes('Q')) rights |= 2;
  if (castling.includes('k')) rights |= 4;
  if (castling.includes('q')) rights |= 8;
  const epSquare = ep && ep !== '-' ? (Number(ep[1]) - 1) * 16 + (ep.charCodeAt(0) - 97) : -1;
  return { board, side: turn === 'b' ? -1 : 1, castle: rights, ep: epSquare };
}

function attacked(board: Int8Array, square: number, by: 1 | -1): boolean {
  // A white pawn attacks up the board, so it sits below the square.
  for (const step of by === 1 ? [-15, -17] : [15, 17]) {
    const at = square + step;
    if (!(at & 0x88) && board[at] === P * by) return true;
  }
  for (const step of KNIGHT) {
    const at = square + step;
    if (!(at & 0x88) && board[at] === N * by) return true;
  }
  for (const step of KING) {
    const at = square + step;
    if (!(at & 0x88) && board[at] === K * by) return true;
  }
  for (const step of DIAGONAL) {
    for (let at = square + step; !(at & 0x88); at += step) {
      const piece = board[at];
      if (piece === 0) continue;
      if (piece === B * by || piece === Q * by) return true;
      break;
    }
  }
  for (const step of STRAIGHT) {
    for (let at = square + step; !(at & 0x88); at += step) {
      const piece = board[at];
      if (piece === 0) continue;
      if (piece === R * by || piece === Q * by) return true;
      break;
    }
  }
  return false;
}

function kingSquare(board: Int8Array, side: 1 | -1): number {
  for (let sq = 0; sq < 128; sq++) if (!(sq & 0x88) && board[sq] === K * side) return sq;
  return -1;
}

function pseudoMoves(pos: Pos, capturesOnly = false): Mv[] {
  const { board, side } = pos;
  const moves: Mv[] = [];
  const add = (from: number, to: number, flag: Mv['flag'] = 0, captured = 0) => {
    const lastRank = side === 1 ? 7 : 0;
    if (Math.abs(board[from]) === P && to >> 4 === lastRank) {
      for (const promo of [Q, N, R, B]) moves.push({ from, to, promo, flag, captured });
    } else {
      moves.push({ from, to, promo: 0, flag, captured });
    }
  };

  for (let from = 0; from < 128; from++) {
    if (from & 0x88) {
      from += 7;
      continue;
    }
    const piece = board[from] * side;
    if (piece <= 0) continue;

    if (piece === P) {
      const dir = side === 1 ? 16 : -16;
      const one = from + dir;
      if (!capturesOnly && !(one & 0x88) && board[one] === 0) {
        add(from, one);
        const startRank = side === 1 ? 1 : 6;
        if (from >> 4 === startRank && board[one + dir] === 0) add(from, one + dir, 1);
      }
      for (const to of [one - 1, one + 1]) {
        if (to & 0x88) continue;
        if (board[to] * side < 0) add(from, to, 0, Math.abs(board[to]));
        else if (to === pos.ep) add(from, to, 2, P);
      }
      continue;
    }

    if (piece === N || piece === K) {
      for (const step of piece === N ? KNIGHT : KING) {
        const to = from + step;
        if (to & 0x88) continue;
        const target = board[to] * side;
        if (target > 0) continue;
        if (target < 0 || !capturesOnly) add(from, to, 0, Math.abs(board[to]));
      }
      continue;
    }

    const rays = piece === B ? DIAGONAL : piece === R ? STRAIGHT : [...DIAGONAL, ...STRAIGHT];
    for (const step of rays) {
      for (let to = from + step; !(to & 0x88); to += step) {
        const target = board[to] * side;
        if (target > 0) break;
        if (target < 0) {
          add(from, to, 0, Math.abs(board[to]));
          break;
        }
        if (!capturesOnly) add(from, to);
      }
    }
  }

  if (!capturesOnly) {
    const home = side === 1 ? 0 : 112;
    const [short, long] = side === 1 ? [1, 2] : [4, 8];
    const them = -side as 1 | -1;
    if (pos.castle & short && !board[home + 5] && !board[home + 6]
      && !attacked(board, home + 4, them) && !attacked(board, home + 5, them) && !attacked(board, home + 6, them)) {
      moves.push({ from: home + 4, to: home + 6, promo: 0, flag: 3, captured: 0 });
    }
    if (pos.castle & long && !board[home + 3] && !board[home + 2] && !board[home + 1]
      && !attacked(board, home + 4, them) && !attacked(board, home + 3, them) && !attacked(board, home + 2, them)) {
      moves.push({ from: home + 4, to: home + 2, promo: 0, flag: 3, captured: 0 });
    }
  }
  return moves;
}

const CORNER_RIGHT: Record<number, number> = { 0: 2, 7: 1, 112: 8, 119: 4 };

/** The position after a pseudo-legal move, or null when it leaves the mover in check. */
function make(pos: Pos, move: Mv): Pos | null {
  const board = pos.board.slice();
  const side = pos.side;
  const piece = board[move.from];
  board[move.from] = 0;
  if (move.flag === 2) board[move.to - 16 * side] = 0;
  board[move.to] = move.promo ? move.promo * side : piece;
  if (move.flag === 3) {
    const [rookFrom, rookTo] = (move.to & 7) === 6 ? [move.to + 1, move.to - 1] : [move.to - 2, move.to + 1];
    board[rookTo] = board[rookFrom];
    board[rookFrom] = 0;
  }
  if (attacked(board, kingSquare(board, side), -side as 1 | -1)) return null;

  let castle = pos.castle;
  if (Math.abs(piece) === K) castle &= side === 1 ? ~3 : ~12;
  castle &= ~(CORNER_RIGHT[move.from] ?? 0) & ~(CORNER_RIGHT[move.to] ?? 0);
  return { board, side: -side as 1 | -1, castle, ep: move.flag === 1 ? move.from + 16 * side : -1 };
}

/** The position's score in centipawns from the side to move's point of view. */
function evaluateBoard(pos: Pos): number {
  let score = 0;
  for (let sq = 0; sq < 128; sq++) {
    if (sq & 0x88) {
      sq += 7;
      continue;
    }
    const piece = pos.board[sq];
    if (!piece) continue;
    const type = Math.abs(piece);
    const rank = sq >> 4;
    const file = sq & 7;
    // White reads the table as drawn (rank 8 first); black reads it mirrored.
    const index = piece > 0 ? (7 - rank) * 8 + file : rank * 8 + file;
    const value = VALUE[type] + PST[type][index];
    score += piece > 0 ? value : -value;
  }
  return score * pos.side;
}

/** The position's score in centipawns from the side to move's point of view. */
export function evaluate(fen: string): number {
  return evaluateBoard(parseFen(fen));
}

/** Captures and promotions first, biggest victim by smallest attacker. */
function order(pos: Pos, moves: Mv[]): Mv[] {
  const weight = (m: Mv) => (m.captured ? 10 * VALUE[m.captured] - VALUE[Math.abs(pos.board[m.from])] : 0) + (m.promo ? VALUE[m.promo] : 0);
  return moves.sort((a, b) => weight(b) - weight(a));
}

interface Budget {
  nodes: number;
}

/** Captures only, until the position is quiet, so a search never stops mid-exchange. */
function quiesce(pos: Pos, alpha: number, beta: number, budget: Budget, depth: number): number {
  budget.nodes++;
  const standPat = evaluateBoard(pos);
  if (standPat >= beta || depth === 0) return standPat;
  if (standPat > alpha) alpha = standPat;
  for (const move of order(pos, pseudoMoves(pos, true))) {
    const next = make(pos, move);
    if (!next) continue;
    const score = -quiesce(next, -beta, -alpha, budget, depth - 1);
    if (score >= beta) return score;
    if (score > alpha) alpha = score;
  }
  return alpha;
}

function search(pos: Pos, depth: number, alpha: number, beta: number, ply: number, budget: Budget): number {
  if (depth === 0) return quiesce(pos, alpha, beta, budget, 6);
  budget.nodes++;
  let best = -Infinity;
  let legal = 0;
  for (const move of order(pos, pseudoMoves(pos))) {
    const next = make(pos, move);
    if (!next) continue;
    legal++;
    const score = -search(next, depth - 1, -beta, -alpha, ply + 1, budget);
    if (score > best) best = score;
    if (score > alpha) alpha = score;
    if (alpha >= beta) break;
  }
  if (legal === 0) return attacked(pos.board, kingSquare(pos.board, pos.side), -pos.side as 1 | -1) ? -MATE + ply : 0;
  return best;
}

const DEPTH: Record<Level, number> = { easy: 1, medium: 2, hard: 4 };

/**
 * The computer's move (UCI) in the position of `fen`, or null when there is
 * none. `random` (0..1) breaks ties and, at the easy level, sometimes picks a
 * weaker move so the game stays winnable.
 */
export function chooseMove(fen: string, level: Level, random: () => number = Math.random): string | null {
  const chess = new Chess(fen);
  const legal = chess.moves({ verbose: true }).map(uciOf);
  if (legal.length === 0) return null;
  if (level === 'easy' && random() < 0.3) return legal[Math.floor(random() * legal.length)];

  const root = parseFen(fen);
  const budget = { nodes: 0 };
  const depth = DEPTH[level];
  let best: string[] = [];
  let bestScore = -Infinity;
  for (const move of order(root, pseudoMoves(root))) {
    const uci = `${square(move.from)}${square(move.to)}${PROMO_LETTER[move.promo]}`;
    if (!legal.includes(uci)) continue;
    const next = make(root, move);
    if (!next) continue;
    const score = -search(next, depth - 1, -Infinity, -bestScore + 1, 1, budget);
    if (score > bestScore) {
      bestScore = score;
      best = [uci];
    } else if (score === bestScore) {
      best.push(uci);
    }
  }
  // Never stuck: chess.js's list is the authority on what is legal.
  if (best.length === 0) return legal[Math.floor(random() * legal.length)];
  return best[Math.floor(random() * best.length)];
}

function square(sq: number): string {
  return `${String.fromCharCode(97 + (sq & 7))}${(sq >> 4) + 1}`;
}

/** Leaf positions `depth` plies ahead on the search board (its self test against chess.js). */
export function perft(fen: string, depth: number): number {
  const walk = (pos: Pos, d: number): number => {
    if (d === 0) return 1;
    let nodes = 0;
    for (const move of pseudoMoves(pos)) {
      const next = make(pos, move);
      if (next) nodes += walk(next, d - 1);
    }
    return nodes;
  };
  return walk(parseFen(fen), depth);
}
