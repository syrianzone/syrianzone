import calendar from '../../../data/liberation-calendar.json';

/**
 * The story's own clock: an hour is an hour during the twelve days, and the
 * months after pass faster. Every place, picture and caption is told by it.
 */
const START = Date.UTC(2024, 10, 26, 21);
const HOUR = 3_600_000;
/** Syria's summer and winter time since 2022. */
const ZONE = 3;

const utc = (local: string): number => Date.parse(`${local}:00Z`) - ZONE * HOUR;
const MARKS = calendar.marks.map(([day, at]) => [(utc(day as string) - START) / HOUR, at as number] as const);

function along(value: number, from: 0 | 1, to: 0 | 1): number {
    const last = MARKS.length - 1;
    if (value <= MARKS[0][from]) return MARKS[0][to];
    if (value >= MARKS[last][from]) return MARKS[last][to];
    const i = MARKS.findIndex((mark) => mark[from] > value);
    const [a, b] = [MARKS[i - 1], MARKS[i]];
    return a[to] + ((value - a[from]) / (b[from] - a[from])) * (b[to] - a[to]);
}

/** A local time such as `2024-11-27T06:35` on the story's clock. */
export const storyTime = (local: string): number => along((utc(local) - START) / HOUR, 0, 1);

/** The real moment of a point on the story's clock. */
export const realTime = (at: number): Date => new Date(START + along(at, 1, 0) * HOUR);

/** The hour of the day in Syria, 0 to 24. */
export function hourOfDay(at: number): number {
    const hours = START / HOUR + along(at, 1, 0) + ZONE;
    return ((hours % 24) + 24) % 24;
}

export const STORY_START = MARKS[0][1];
export const STORY_END = MARKS[MARKS.length - 1][1];
export const LAND_BOX = calendar.box as [number, number, number, number];
export const HOURS_CELL = calendar.cell;

/** The relief, and when each point of it changed hands. */
export const LAND_URL = '/assets/liberation/land.webp?v=1';
export const HOURS_URL = '/assets/liberation/hours.bin?v=1';
