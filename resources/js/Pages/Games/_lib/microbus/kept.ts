// What the bus remembers on this device: the city and level chosen last, the painted cars caught, and what the player
// already knows how to do.
import { readRecord, readSave, recordResult, writeSave } from '../scores';
import { CITIES, type CityId } from './cities';
import { LEVELS } from './levels';
import { WRITINGS } from './writings';

const LESSONS = ['how', 'paid', 'call', 'horn', 'slept'] as const;
export type Lesson = (typeof LESSONS)[number];

export interface Kept {
  city: CityId;
  /** In `LEVELS`. */
  level: number;
  /** Names in `WRITINGS`. */
  writings: readonly string[];
  /** How many times each thing has been done. */
  learned: Readonly<Record<Lesson, number>>;
}

const lessons = (count: (lesson: Lesson) => number): Kept['learned'] => Object.fromEntries(LESSONS.map((lesson) => [lesson, count(lesson)])) as Record<Lesson, number>;

export const NEW_HERE: Kept = { city: CITIES[0].id, level: 0, writings: [], learned: lessons(() => 0) };

const record = (value: unknown): Record<string, unknown> => (typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {});

/** What was kept, whatever has happened to it since: a value the game does not know is a new one. */
export function readKept(): Kept {
  const { city, level, writings, learned } = record(readSave('microbus'));
  const names: unknown[] = Array.isArray(writings) ? writings : [];
  const counts = record(learned);
  return {
    city: CITIES.find(({ id }) => id === city)?.id ?? NEW_HERE.city,
    level: typeof level === 'number' && level in LEVELS ? level : NEW_HERE.level,
    writings: WRITINGS.map(({ name }) => name).filter((name) => names.includes(name)),
    learned: lessons((lesson) => Math.max(Number(counts[lesson]) || 0, 0)),
  };
}

export const writeKept = (kept: Kept): void => writeSave('microbus', kept);

/** The most passengers of one ride, for each of `LEVELS`. */
const RECORDS = ['microbus-0', 'microbus-1', 'microbus-2'] as const;

export const readBest = (): number[] => RECORDS.map(readRecord);

/** Whether this ride is the best of its level. */
export const recordRide = (level: number, riders: number): boolean => recordResult(RECORDS[level], riders, 'higher').improved;
