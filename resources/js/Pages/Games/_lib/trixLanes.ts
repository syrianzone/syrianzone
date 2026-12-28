import type { Suit } from '@/Domain/games/cards';

/** The rank a suit starts from in التركس: the Jack. */
const PIVOT = 11;
/** Playing powers from the ace down to the two. */
export const LANE_POWERS: readonly number[] = Array.from({ length: 13 }, (_, i) => 14 - i);

export type LanePlace = 'laid' | 'open' | 'closed';

/**
 * Each place of one suit's lane, by power: laid, open (the next card this suit
 * takes, above or below), or still closed. An untouched suit opens at the Jack.
 */
export function lanePlaces(laid: readonly number[]): Record<number, LanePlace> {
  const open = laid.length === 0 ? [PIVOT] : [Math.min(...laid) - 1, Math.max(...laid) + 1];
  return Object.fromEntries(
    LANE_POWERS.map((power) => [power, laid.includes(power) ? 'laid' : open.includes(power) ? 'open' : 'closed']),
  );
}

/** The id of the card with this suit and power (`Domain/games/cards.ts`: the ace is rank 1). */
export const laneCardId = (suit: Suit, power: number): string => `${suit}${power === 14 ? 1 : power}`;
