import type { Level } from '../levels';
import { seeded } from '../solitaire';
import { WAITING, newWant, served, type Order } from './orders';
import { HAND, dealShapes } from './deal';
import { LINES, covered, emptyTray, fits, fullLines, spotsFor, trayBits, type Kind, type Piece, type Tray } from './tray';

// One tray from its first piece to the last. A run is a value that never changes
// in place: `drop` gives the next one and says what happened, and the page shows it.

/** The shop has customers, the classic is the bare puzzle, and the tray of the day is the same thirty pieces for everybody. */
export type Mode = 'shop' | 'classic' | 'today';

/** How many sweets there are pictures of. */
export const KINDS = 7;
/** Fewer sweets on the tray make an order easier to fill. */
const ON_SALE: Record<Level, number> = { easy: 4, medium: 5, hard: 6 };

export interface Run {
  mode: Mode;
  level: Level;
  tray: Tray;
  /** The shelf: a piece that has been put down leaves its place empty until all three are gone. */
  hand: readonly (Piece | null)[];
  /** What is sold in this run. */
  kinds: readonly Kind[];
  score: number;
  /** Placements in a row that closed a line, with room for a few that did not. */
  streak: number;
  /** Placements since the last line. */
  quiet: number;
  /** Lines closed. */
  boxes: number;
  /** Customers who went home with their box. */
  served: number;
  /** The first customer of this run; the others follow in their order. */
  first: number;
  /** Who waits at the counter; nobody outside the shop. */
  orders: readonly Order[];
  /** Threes dealt so far. */
  dealt: number;
  /** Where the chance of this run goes on: a piece taken back and put down again brings the same three. */
  seed: number;
}

/** What one piece did. */
export interface Dropped {
  cells: readonly number[];
  kind: Kind;
  /** The lines it closed, by number, and what was on them. */
  lines: readonly number[];
  gone: readonly { cell: number; kind: Kind }[];
  given: readonly { order: Order; line: number }[];
  gained: number;
  /** The tray is empty again. */
  swept: boolean;
  /** New pieces came. */
  dealt: boolean;
}

/** Points for one, two, three… lines at once. */
const LINE_POINTS = [0, 10, 30, 60, 100, 150, 210];
const SWEPT_POINTS = 200;
/** A combo lives through this many placements without a line. */
export const PATIENCE = 3;
/** A combo counts up to this many times. */
const MOST = 10;

type Chance = () => number;
/** The threes of the tray of the day, in their order. */
export type Plan = readonly (readonly Piece[])[];

const shuffled = <T>(from: readonly T[], random: Chance): T[] => {
  const all = [...from];
  for (let i = all.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [all[i], all[j]] = [all[j], all[i]];
  }
  return all;
};

/** Half of the pieces are of a sweet somebody waits for, so an order can be filled. */
const WANTED = 0.45;

function dressed(shapes: readonly number[], { kinds, orders }: Pick<Run, 'kinds' | 'orders'>, random: Chance): Piece[] {
  const wanted = orders.flatMap(({ want }) => (want.of === 'sweet' ? [want.kind] : []));
  return shapes.map((shape) => {
    const from = wanted.length > 0 && random() < WANTED ? wanted : kinds;
    return { shape, kind: from[Math.floor(random() * from.length)] };
  });
}

const dealTo = (run: Run, random: Chance, plan?: Plan): Run => ({
  ...run,
  hand: plan ? (plan[run.dealt] ?? Array.from({ length: HAND }, () => null)) : dressed(dealShapes(trayBits(run.tray), run.level, random), run, random),
  dealt: run.dealt + 1,
});

const nextOrder = (run: Run, id: number, random: Chance): Order => ({ who: run.first + id, id, want: newWant(run.level, run.kinds, run.orders.map(({ want }) => want), random) });

function withCustomers(run: Run, random: Chance): Run {
  if (run.mode !== 'shop') return run;
  let next = run;
  while (next.orders.length < WAITING) {
    const id = next.served + next.orders.length;
    next = { ...next, orders: [...next.orders, nextOrder(next, id, random)] };
  }
  return next;
}

const nextSeed = (random: Chance): number => Math.floor(random() * 2_147_483_647);

export function newRun(mode: Mode, level: Level, seed: number, plan?: Plan): Run {
  const random = seeded(seed);
  const all = Array.from({ length: KINDS }, (_, kind) => kind);
  const kinds = mode === 'shop' ? shuffled(all, random).slice(0, ON_SALE[level]) : all;
  const bare: Run = { mode, level, tray: emptyTray(), hand: [], kinds, score: 0, streak: 0, quiet: 0, boxes: 0, served: 0, first: Math.floor(random() * 1_000), orders: [], dealt: 0, seed: 0 };
  return { ...dealTo(withCustomers(bare, random), random, plan), seed: nextSeed(random) };
}

interface Table {
  /** The pieces of the day. */
  plan?: Plan;
  /** The customers who stand at the counter by now: nobody is served before they have come in. */
  seen?: readonly number[];
}

/** What putting a piece of the shelf down does, or null where it does not fit. */
export function drop(run: Run, slot: number, at: number, { plan, seen }: Table = {}): { run: Run; dropped: Dropped } | null {
  const piece = run.hand[slot];
  if (!piece || !fits(run.tray, piece.shape, at)) return null;
  const random = seeded(run.seed);
  const cells = covered(piece.shape, at)!;
  const laid = run.tray.map((kind, cell) => (cells.includes(cell) ? piece.kind : kind));
  const lines = fullLines(laid);
  const leaving = new Set(lines.flatMap((line) => LINES[line]));
  const tray = laid.map((kind, cell) => (leaving.has(cell) ? null : kind));

  const waiting = seen ? run.orders.filter(({ id }) => seen.includes(id)) : run.orders;
  const given = served(waiting, lines.map((line) => LINES[line].map((cell) => laid[cell]!)));
  const closed = lines.length > 0;
  const streak = closed ? Math.min(run.streak + 1, MOST) : run.quiet + 1 >= PATIENCE ? 0 : run.streak;
  const swept = closed && tray.every((kind) => kind === null);
  const gained = cells.length + LINE_POINTS[Math.min(lines.length, LINE_POINTS.length - 1)] * streak * (1 + given.length) + (swept ? SWEPT_POINTS : 0);

  const staying = run.orders.filter((order) => !given.some((one) => one.order.id === order.id));
  const hand = run.hand.map((one, i) => (i === slot ? null : one));
  const next = withCustomers(
    { ...run, tray, hand, streak, quiet: closed ? 0 : run.quiet + 1, score: run.score + gained, boxes: run.boxes + lines.length, served: run.served + given.length, orders: staying },
    random,
  );
  const empty = hand.every((one) => one === null);
  const after = empty ? dealTo(next, random, plan) : next;
  return {
    run: { ...after, seed: nextSeed(random) },
    dropped: {
      cells,
      kind: piece.kind,
      lines,
      gone: [...leaving].map((cell) => ({ cell, kind: laid[cell]! })),
      given: given.map(({ order, line }) => ({ order, line: lines[line] })),
      gained,
      swept,
      dealt: empty && after.hand.some((one) => one !== null),
    },
  };
}

/** Whether a piece of the shelf fits anywhere. */
export const fitsSomewhere = (tray: Tray, { shape }: Piece): boolean => spotsFor(trayBits(tray), shape).length > 0;

/** `stuck` when nothing on the shelf fits, `done` when the pieces of the day are all on the tray. */
export function phaseOf(run: Run): 'playing' | 'stuck' | 'done' {
  const left = run.hand.filter((piece): piece is Piece => piece !== null);
  if (left.length === 0) return 'done';
  return left.some((piece) => fitsSomewhere(run.tray, piece)) ? 'playing' : 'stuck';
}
