import type { Level } from '../levels';
import type { Kind } from './tray';

// What the customers ask for. Every full line of the tray is a box, and a box
// that is what somebody waits for is theirs. Nobody is in a hurry and nobody is
// ever angry: an order only makes the points of its line count double.

export type Want =
  /** A box with at least this many of one sweet. */
  | { of: 'sweet'; kind: Kind; count: number }
  /** A box with at least this many different sweets. */
  | { of: 'mixed'; count: number }
  /** This many boxes at once. */
  | { of: 'boxes'; count: number };

export interface Order {
  /** The customer: `CUSTOMERS` is gone round in a circle. */
  who: number;
  /** Counts the customers of a game, so each has a name of their own on the screen. */
  id: number;
  want: Want;
}

/** How many wait at the counter. */
export const WAITING = 2;

/** What a box must hold: of one sweet, and of different ones. */
const ASKED: Record<Level, { sweet: number; mixed: number }> = {
  easy: { sweet: 3, mixed: 3 },
  medium: { sweet: 4, mixed: 4 },
  hard: { sweet: 5, mixed: 5 },
};
/** Of ten customers, how many want a mixed box and how many two boxes at once; the others name one sweet. */
const SHARE: Record<Level, { mixed: number; boxes: number }> = {
  easy: { mixed: 3, boxes: 0 },
  medium: { mixed: 2, boxes: 2 },
  hard: { mixed: 2, boxes: 3 },
};

const kindOfOrder = (want: Want): string => (want.of === 'sweet' ? `sweet${want.kind}` : want.of);

/** Something nobody else at the counter is waiting for. */
export function newWant(level: Level, kinds: readonly Kind[], waiting: readonly Want[], random: () => number): Want {
  const asked = ASKED[level];
  const share = SHARE[level];
  const taken = new Set(waiting.map(kindOfOrder));
  const throwTen = random() * 10;
  if (throwTen < share.mixed && !taken.has('mixed')) return { of: 'mixed', count: asked.mixed };
  if (throwTen >= 10 - share.boxes && !taken.has('boxes')) return { of: 'boxes', count: 2 };
  const free = kinds.filter((kind) => !taken.has(`sweet${kind}`));
  return { of: 'sweet', kind: free[Math.floor(random() * free.length)], count: asked.sweet };
}

/** Whether this line, given as its sweets, is what somebody asked for. Two boxes at once are not a matter of one line. */
export function holds(want: Want, line: readonly Kind[]): boolean {
  if (want.of === 'sweet') return line.filter((kind) => kind === want.kind).length >= want.count;
  if (want.of === 'mixed') return new Set(line).size >= want.count;
  return false;
}

/** Who gets what they wait for from these lines: each order with the number of its line. A line is one box, for one customer. */
export function served(orders: readonly Order[], lines: readonly (readonly Kind[])[]): { order: Order; line: number }[] {
  const given = new Set<number>();
  return orders.flatMap((order) => {
    if (order.want.of === 'boxes') return lines.length >= order.want.count ? [{ order, line: lines.length - 1 }] : [];
    const line = lines.findIndex((sweets, i) => !given.has(i) && holds(order.want, sweets));
    if (line < 0) return [];
    given.add(line);
    return [{ order, line }];
  });
}
