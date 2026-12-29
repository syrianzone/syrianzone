import { SPOTS, dropBits, type Bits } from './tray';
import { playable } from './deal';

// Somebody who plays well, one piece at a time. It fills the tray of the day, so
// that all its pieces are known to fit, and the tests let it play at every level.

const COUNT = (bits: number): number => {
  let n = bits - ((bits >>> 1) & 0x55555555);
  n = (n & 0x33333333) + ((n >>> 2) & 0x33333333);
  return (((n + (n >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
};

/** How many neighbours differ, one filled and one empty: a ragged tray has many. */
function edges({ low, high }: Bits): number {
  const across = (bits: number): number => COUNT((bits ^ (bits >>> 1)) & 0x7f7f7f7f);
  const down = COUNT((low ^ (low >>> 8)) & 0x00ffffff) + COUNT((high ^ (high >>> 8)) & 0x00ffffff) + COUNT(((low >>> 24) ^ high) & 0xff);
  return across(low) + across(high) + down;
}

/** The square of nine, the hardest to place. */
const NINE = 12;
const roomForNine = (on: Bits): number => SPOTS[NINE].filter((spot) => (on.low & spot.low) === 0 && (on.high & spot.high) === 0).length;

const worth = (on: Bits, lines: number): number => lines * 12 - edges(on) * 2 - (COUNT(on.low) + COUNT(on.high)) + Math.min(roomForNine(on), 6) * 3;

export interface Move {
  /** Which of the shapes, and where. */
  index: number;
  at: number;
}

/** The best next move with these shapes, or null when none of them fits. `careful` leaves room for the others. */
export function bestMove(on: Bits, shapes: readonly number[], careful: boolean, blur: () => number = () => 0): Move | null {
  const moves = shapes.flatMap((shape, index) =>
    SPOTS[shape].flatMap((spot) => {
      if ((on.low & spot.low) !== 0 || (on.high & spot.high) !== 0) return [];
      const after = dropBits(on, spot);
      return [{ index, at: spot.at, after, worth: worth(after, after.lines) + blur() }];
    }),
  );
  const sorted = moves.sort((a, b) => b.worth - a.worth || a.index - b.index || a.at - b.at);
  const found = careful ? sorted.find(({ index, after }) => playable(after, shapes.toSpliced(index, 1))) : sorted[0];
  return found ? { index: found.index, at: found.at } : null;
}
