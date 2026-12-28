import { shuffle } from '@/Domain/games/cards';

/** A number from 0 up to 1, like `Math.random`. */
export type Chance = () => number;

export const oneOf = <T>(list: readonly T[], random: Chance = Math.random): T => list[Math.floor(random() * list.length)];

/** Takes things out in a new order, and starts again only when the bag is empty: nothing comes back soon. */
export function bagOf<T>(list: readonly T[], random: Chance = Math.random): () => T {
  let left: T[] = [];
  return () => {
    if (left.length === 0) left = shuffle([...list], random);
    return left.pop()!;
  };
}
