import { LEVELS, type Level } from '../levels';
import type { GAMES_RECORD_KEYS } from '../scores';
import { KINDS, phaseOf, type Mode, type Run } from './game';
import { HAND } from './deal';
import { WAITING, type Order, type Want } from './orders';
import { CELLS, SHAPES, fullLines, type Piece, type Tray } from './tray';

// What this device keeps: which way was played last, a tray that was left in the
// middle for each way, and the best of today's tray.

export interface Kept {
  mode: Mode;
  runs: Partial<Record<Mode, Run>>;
  /** The day `runs.today` and `best` belong to. */
  day: string;
  best: number;
}

const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0;
const isKind = (value: unknown): value is number => isCount(value) && value < KINDS;

function readTray(saved: unknown): Tray | null {
  if (typeof saved !== 'string' || !new RegExp(`^[.0-${KINDS - 1}]{${CELLS}}$`).test(saved)) return null;
  const tray = [...saved].map((cell) => (cell === '.' ? null : Number(cell)));
  return fullLines(tray).length > 0 ? null : tray;
}

function readPiece(saved: unknown): Piece | null | undefined {
  if (saved === null) return null;
  const { shape, kind } = (saved ?? {}) as Partial<Piece>;
  return isCount(shape) && shape < SHAPES.length && isKind(kind) ? { shape, kind } : undefined;
}

function isWant(value: unknown): value is Want {
  const { of, count, kind } = (value ?? {}) as { of?: unknown; count?: unknown; kind?: unknown };
  return isCount(count) && ((of === 'sweet' && isKind(kind)) || of === 'mixed' || of === 'boxes');
}
const isOrder = (value: unknown): value is Order => {
  const { who, id, want } = (value ?? {}) as Partial<Order>;
  return isCount(who) && isCount(id) && isWant(want);
};

/** A saved run, or null when it is not one that can go on. */
function readRun(mode: Mode, saved: unknown): Run | null {
  if (typeof saved !== 'object' || saved === null) return null;
  const run = saved as Record<keyof Run, unknown>;
  const tray = readTray(run.tray);
  const hand = Array.isArray(run.hand) && run.hand.length === HAND ? run.hand.map(readPiece) : [undefined];
  const level = LEVELS.find(({ value }) => value === run.level)?.value;
  const counts = [run.score, run.streak, run.quiet, run.boxes, run.served, run.first, run.dealt, run.seed];
  const kinds = Array.isArray(run.kinds) && run.kinds.length > 0 && run.kinds.every(isKind) ? run.kinds : null;
  const orders = Array.isArray(run.orders) && run.orders.length === (mode === 'shop' ? WAITING : 0) && run.orders.every(isOrder) ? run.orders : null;
  if (!tray || !level || !kinds || !orders || !counts.every(isCount) || !hand.every((piece) => piece !== undefined)) return null;
  const [score, streak, quiet, boxes, served, first, dealt, seed] = counts;
  const read: Run = { mode, level, tray, hand, kinds, orders, score, streak, quiet, boxes, served, first, dealt, seed };
  return phaseOf(read) === 'playing' ? read : null;
}

export function readKept(saved: unknown, day: string): Kept {
  const { v, mode, runs, day: keptDay, best } = (typeof saved === 'object' && saved !== null ? saved : {}) as Record<string, unknown>;
  const modes: Mode[] = ['shop', 'classic', 'today'];
  if (v !== 1) return { mode: 'shop', runs: {}, day, best: 0 };
  const today = keptDay === day;
  const all = (typeof runs === 'object' && runs !== null ? runs : {}) as Partial<Record<Mode, unknown>>;
  return {
    mode: modes.find((one) => one === mode) ?? 'shop',
    runs: Object.fromEntries(modes.flatMap((one) => {
      const run = one === 'today' && !today ? null : readRun(one, all[one]);
      return run ? [[one, run]] : [];
    })),
    day,
    best: today && isCount(best) ? best : 0,
  };
}

export const writeKept = (kept: Kept): unknown => ({
  v: 1,
  ...kept,
  runs: Object.fromEntries(Object.entries(kept.runs).map(([mode, run]) => [mode, { ...run, tray: run.tray.map((kind) => kind ?? '.').join('') }])),
});

/** The best score of a way to play: one for each level. */
export const recordKey = (mode: Exclude<Mode, 'today'>, level: Level): keyof typeof GAMES_RECORD_KEYS => `siniyeh-${mode}-${level}`;
