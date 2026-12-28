import type { Move } from 'chess.js';
import type { Colour } from './chess';
import { playSound, type GameSound } from './gameSounds';

/** How heavy each piece is set down. */
const WEIGHT: Record<Move['piece'], number> = { p: 0, n: 0.4, b: 0.4, r: 0.6, q: 0.8, k: 1 };

type Played = Pick<Move, 'san' | 'promotion' | 'captured'>;

export function moveSound(move: Played): GameSound {
  if (move.san.endsWith('+')) return 'check';
  if (move.promotion) return 'promotion';
  if (move.san.startsWith('O-O')) return 'castle';
  return move.captured ? 'take' : 'move';
}

/** A move as it is heard from the side at the bottom of the board. */
export function playMove(move: Played & Pick<Move, 'piece' | 'to'>, near: Colour): void {
  const file = (move.to.charCodeAt(0) - 'a'.charCodeAt(0) - 3.5) / 3.5;
  playSound(moveSound(move), { force: WEIGHT[move.piece], pan: file * (near === 'w' ? 0.45 : -0.45) });
}
