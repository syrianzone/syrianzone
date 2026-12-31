import type { Move, PieceSymbol } from 'chess.js';
import type { Colour } from './chess';

const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

/** A promotion increases material by the new piece minus the pawn it replaces. */
export function capturedMaterial(history: readonly Move[], side: Colour) {
  const pieces: PieceSymbol[] = [];
  let advantage = 0;
  for (const { color, captured, promotion } of history) {
    if (captured && color === side) pieces.push(captured);
    const gain = (captured ? VALUE[captured] : 0) + (promotion ? VALUE[promotion] - VALUE.p : 0);
    advantage += color === side ? gain : -gain;
  }
  pieces.sort((a, b) => VALUE[a] - VALUE[b]);
  return { pieces, advantage };
}
