import { seeded } from '../solitaire';
import { dealShapes } from './deal';
import { KINDS, type Plan } from './game';
import { bestMove } from './player';
import { SPOTS, dropBits, type Bits, type Piece } from './tray';

// The tray of the day: ten threes, the same ones in the same order for everybody.
// They are dealt to a player who puts every one of them down, so it can be done.

export const THREES = 10;

const seedOf = (day: string): number => [...day].reduce((seed, letter) => Math.imul(seed ^ letter.charCodeAt(0), 16_777_619), 2_166_136_261);

/** The pieces of a day, given as `2026-12-29`. */
export function planOf(day: string): Plan {
  const random = seeded(seedOf(`siniyeh ${day}`));
  let on: Bits = { low: 0, high: 0 };
  return Array.from({ length: THREES }, () => {
    const shapes = dealShapes(on, 'medium', random);
    const three: Piece[] = shapes.map((shape) => ({ shape, kind: Math.floor(random() * KINDS) }));
    let left = shapes;
    while (left.length > 0) {
      const move = bestMove(on, left, true)!;
      on = dropBits(on, SPOTS[left[move.index]].find(({ at }) => at === move.at)!);
      left = left.toSpliced(move.index, 1);
    }
    return three;
  });
}
