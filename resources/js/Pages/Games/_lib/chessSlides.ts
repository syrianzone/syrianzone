import type { Move, Square } from 'chess.js';
import type { Colour } from './chess';

/** How far a piece starts from where it lands, in squares on screen: x to the right, y down. */
export interface Slide {
  x: number;
  y: number;
}

function slideOffset(from: string, to: string, orientation: Colour): Slide {
  const sign = orientation === 'w' ? 1 : -1;
  return {
    x: sign * (from.charCodeAt(0) - to.charCodeAt(0)),
    y: sign * (Number(to[1]) - Number(from[1])),
  };
}

/** Every piece a move brings to its square, by that square: castling moves the rook too. */
export function slidesOf(move: Pick<Move, 'from' | 'to' | 'san'>, orientation: Colour): Map<Square, Slide> {
  const slides = new Map<Square, Slide>([[move.to, slideOffset(move.from, move.to, orientation)]]);
  if (move.san.startsWith('O-O')) {
    const rank = move.to[1];
    const [from, to] = move.san.startsWith('O-O-O') ? ['a', 'd'] : ['h', 'f'];
    slides.set(`${to}${rank}` as Square, slideOffset(from + rank, to + rank, orientation));
  }
  return slides;
}

/** Whether the piece a move takes stood on the square it goes to; a pawn taken in passing did not. */
export const capturedStands = ({ piece, from, to, before }: Pick<Move, 'piece' | 'from' | 'to' | 'before'>): boolean =>
  piece !== 'p' || from[0] === to[0] || before.split(' ')[3] !== to;
