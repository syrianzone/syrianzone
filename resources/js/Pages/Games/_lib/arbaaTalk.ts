import { canPlay, isOver, other, play, type ArbaaState, type Player } from './arbaa';
import type { Talk } from './voices';

/** Whoever plays against the reader, in the cast of a table of two. */
const RIVAL = 1;

const winsAt = (state: ArbaaState, player: Player, col: number): boolean =>
  canPlay(state, col) && play({ ...state, turn: player }, col)?.winner === player;

/** What the last disc gives the computer player to talk about; `prev` is the board before it, null in a new game. */
export function arbaaTalk(prev: ArbaaState | null, next: ArbaaState, human: Player): Talk[] {
  if (!prev) return [{ seat: RIVAL, moment: 'rival', chance: 0.6 }];
  if (next.winner) return [{ seat: RIVAL, moment: next.winner === human ? 'lostMatch' : 'wonMatch', chance: 1 }];
  // A move taken back, or a board full of discs, is nobody's doing.
  if (isOver(next) || next.moves.length !== prev.moves.length + 1) return [];
  const col = next.moves[next.moves.length - 1];
  if (!winsAt(prev, other(prev.turn), col)) return [];
  return prev.turn === human ? [{ seat: RIVAL, moment: 'robbed', chance: 0.8 }] : [{ seat: RIVAL, moment: 'blocked', chance: 0.8 }];
}
