// What the house remembers on this device: the level chosen last, what the player already knows how to do, and what the
// neighbours brought.
import { readRecord, readSave, recordResult, writeSave } from '../scores';
import { LEVELS } from './levels';
import { NEIGHBOURS, type NeighbourId } from './neighbours';

const LESSONS = ['how', 'plug', 'lever', 'iron', 'pull', 'surge', 'greet'] as const;
export type Lesson = (typeof LESSONS)[number];

export interface Kept {
  /** In `LEVELS`. */
  level: number;
  /** How many times each thing has been done. */
  learned: Readonly<Record<Lesson, number>>;
  /** Whose dish has been on the table, in the order of `NEIGHBOURS`. */
  dishes: readonly NeighbourId[];
}

const lessons = (count: (lesson: Lesson) => number): Kept['learned'] => Object.fromEntries(LESSONS.map((lesson) => [lesson, count(lesson)])) as Record<Lesson, number>;

export const NEW_HERE: Kept = { level: 0, learned: lessons(() => 0), dishes: [] };

export const dishesOf = (ids: readonly unknown[]): readonly NeighbourId[] => NEIGHBOURS.map(({ id }) => id).filter((id) => ids.includes(id));

const record = (value: unknown): Record<string, unknown> => (typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {});

/** What was kept, whatever has happened to it since: a value the game does not know is a new one. */
export function readKept(): Kept {
  const { level, learned, dishes } = record(readSave('kahraba'));
  const counts = record(learned);
  return {
    level: typeof level === 'number' && level in LEVELS ? level : NEW_HERE.level,
    learned: lessons((lesson) => Math.max(Number(counts[lesson]) || 0, 0)),
    dishes: dishesOf(Array.isArray(dishes) ? dishes : []),
  };
}

export const writeKept = (kept: Kept): void => writeSave('kahraba', kept);

/** The most things done in one game, for each of `LEVELS`. */
const RECORDS = ['kahraba-0', 'kahraba-1', 'kahraba-2'] as const;

export const readBest = (): number[] => RECORDS.map(readRecord);

/** Whether this game is the best of its level. */
export const recordHouse = (level: number, jobs: number): boolean => recordResult(RECORDS[level], jobs, 'higher').improved;
