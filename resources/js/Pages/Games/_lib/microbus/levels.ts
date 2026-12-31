/** One of the three ways to ride. */
interface Level {
  name: string;
  /** How hard the first line is, and how much each line adds. */
  start: number;
  step: number;
  /** Stretches how long everything waits. */
  ease: number;
  /** Seconds to breathe after a passenger. */
  rest: number;
  /** How many of the new things are there from the first line. */
  ahead: number;
  /** For how many passengers the sum is written in the empty hand. */
  hints: number;
}

export const LEVELS: readonly Level[] = [
  { name: 'عالرايق', start: 0, step: 0.4, ease: 2, rest: 2.4, ahead: 0, hints: 8 },
  { name: 'عالعادي', start: 0.2, step: 0.6, ease: 1.5, rest: 1.5, ahead: 1, hints: 3 },
  { name: 'عالسريع', start: 1.8, step: 0.9, ease: 1.1, rest: 0.8, ahead: 4, hints: 0 },
];

/** How one line of a ride goes. Times are in seconds. */
export interface Pace {
  ease: number;
  rest: number;
  /** Passengers who pay before the last stop. */
  customers: number;
  /** How fast the bus goes, up to 1. */
  speed: number;
  /** Practice: nobody runs out of time, and too much change comes back. */
  still: boolean;
  /** One thing at a time. */
  alone: boolean;
  /** How many passengers may wait at once, the gap between them, and how long each waits. */
  asking: number;
  gap: number;
  patience: number;
  /** How many may pay together. */
  people: number;
  calls: boolean;
  hens: boolean;
  /** How likely a passenger falls asleep, and how likely somebody pays exactly. */
  sleepers: number;
  exact: number;
  /** Seconds between two bumps, or 0 for a smooth road. */
  bumps: number;
}

/** Line number `line` of a ride, from 0. Until everything new has been met, each line brings one new thing. */
export function paceOf(line: number, level: number): Pace {
  const { start, step, ease, rest, ahead } = LEVELS[level];
  const hard = start + line * step + Math.max(line - 4, 0) * 0.5;
  const met = line + ahead;
  return {
    ease,
    rest,
    customers: Math.min(6 + line * 2, 16),
    speed: Math.min(0.35 + hard * 0.12, 1),
    still: level === 0 && line === 0,
    alone: level === 0 && line < 5,
    asking: Math.min(1 + Math.floor(hard / 1.1), 4),
    gap: Math.max(4 - hard * 0.7, 0.9),
    patience: Math.max(26 - hard * 3, 8) * ease,
    people: Math.min(2 + Math.floor(hard), 4),
    calls: met > 0,
    hens: met > 1,
    sleepers: met > 2 ? 0.28 : 0,
    exact: met > 2 ? 0.12 : 0,
    bumps: met > 3 ? Math.max(24 - hard * 2, 12) : 0,
  };
}
