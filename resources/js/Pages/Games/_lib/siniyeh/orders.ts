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

/**
 * Who gets what they wait for from these lines: each order with the number of its line.
 * A line is one box, for one customer. Two boxes at once are the harder wish, so they are
 * put aside first, and nobody takes a line another one waits for while there is a different one.
 */
export function served(orders: readonly Order[], lines: readonly (readonly Kind[])[]): { order: Order; line: number }[] {
  const left = new Set(lines.keys());
  const forTwo = ({ want }: Order): number => (want.of === 'boxes' ? 0 : 1);
  return orders.toSorted((a, b) => forTwo(a) - forTwo(b)).flatMap((order) => {
    const { want } = order;
    const wantedToo = (line: number): number => (orders.some((other) => other !== order && holds(other.want, lines[line])) ? 1 : 0);
    const good = [...left].filter((line) => want.of === 'boxes' || holds(want, lines[line])).sort((a, b) => wantedToo(a) - wantedToo(b));
    const needs = want.of === 'boxes' ? want.count : 1;
    if (good.length < needs) return [];
    const taken = good.slice(0, needs);
    taken.forEach((line) => left.delete(line));
    return [{ order, line: taken[needs - 1] }];
  });
}
