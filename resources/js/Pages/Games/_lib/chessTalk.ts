import type { Move, PieceSymbol } from 'chess.js';
import type { Colour, Outcome } from './chess';
import type { Moment, Talk } from './voices';

/** Whoever plays against the reader, in the cast of a table of two. */
const RIVAL = 1;

/** How often the loss of a piece is worth a word. */
const WORTH: Partial<Record<PieceSymbol, number>> = { q: 1, r: 0.6, b: 0.25, n: 0.25 };

const talk = (moment: Moment, chance: number): Talk => ({ seat: RIVAL, moment, chance });

/** What the last move gives the computer player to talk about, the most telling first; no move in a new game. */
export function chessTalk(move: Pick<Move, 'color' | 'san' | 'captured' | 'promotion'> | undefined, outcome: Outcome | null, human: Colour): Talk[] {
  if (!move) return [talk('rival', 0.6)];
  if (outcome) return outcome.winner === null ? [] : [talk(outcome.winner === human ? 'lostMatch' : 'wonMatch', 1)];
  const theirs = move.color !== human;
  const worth = move.captured && WORTH[move.captured];
  return [
    ...(worth ? [talk(theirs ? 'ate' : 'eaten', worth)] : []),
    ...(theirs && move.promotion === 'q' ? [talk('crowned', 0.8)] : []),
    ...(move.san.endsWith('+') ? [talk(theirs ? 'check' : 'checked', 0.45)] : []),
  ];
}
