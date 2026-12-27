/** What each night brings that was not there before. */
export const NEWS = ['plug', 'breaker', 'iron', 'lift', 'pump', 'battery', 'surge', 'neighbour', 'dryer'] as const;
export type News = (typeof NEWS)[number];

/** One of the three ways to play, named after the hours with power and the hours without. */
interface Level {
  name: string;
  /** Seconds the power stays, and seconds it is away. */
  stays: readonly [number, number];
  away: readonly [number, number];
  /** How much longer than needed a night is: on the first one, what each night takes off, and the least. */
  slack: readonly [first: number, each: number, least: number];
  /** How many of the new things are there from the first night. */
  ahead: number;
  /** Stretches how long people wait. */
  ease: number;
  /** Seconds the lamp trembles before the power goes. */
  trembles: number;
  /** Seconds the breaker holds too much, and seconds it is too hot to lift. */
  holds: number;
  hot: number;
  /** Pulls that bring the lift to a door. */
  pulls: number;
  /** How likely the lamp trembles for nothing. */
  teases: number;
}

export const LEVELS: readonly Level[] = [
  { name: 'تلاتة بتلاتة', stays: [18, 26], away: [5, 7], slack: [2.9, 0.16, 0.9], ahead: 0, ease: 1.8, trembles: 3.6, holds: 3, hot: 1, pulls: 5, teases: 0 },
  { name: 'ساعتين بأربعة', stays: [13, 20], away: [5.5, 8], slack: [1.6, 0.1, 0.75], ahead: 2, ease: 1.3, trembles: 2.6, holds: 2.2, hot: 1.8, pulls: 7, teases: 0.12 },
  { name: 'ساعة بخمسة', stays: [8, 15], away: [5.5, 8.5], slack: [1.4, 0.08, 0.7], ahead: 5, ease: 1, trembles: 1.7, holds: 1.5, hot: 2.4, pulls: 9, teases: 0.25 },
];

/** How one night goes. Times are in seconds. */
export interface Pace extends Pick<Level, 'stays' | 'away' | 'ease' | 'trembles' | 'holds' | 'hot' | 'pulls' | 'teases'> {
  slack: number;
  /** Practice: the night waits for the family, and no candle goes out. */
  still: boolean;
  /** How many things the family needs. */
  needs: number;
  /** How likely strong current comes with each visit of the power. */
  surges: number;
  /** How likely the neighbour knocks with each visit. */
  knocks: number;
  /** How many of `NEWS` have been met, and the one met tonight. */
  met: number;
  news: News | null;
}

/** Night number `night` of a game, from 0. */
export function paceOf(night: number, level: number): Pace {
  const { slack: [first, each, least], ahead, ...rest } = LEVELS[level];
  const met = Math.min(night + ahead + 1, NEWS.length);
  const knows = (news: News): boolean => NEWS.indexOf(news) < met;
  // Once everything has been met, each night is a little shorter for ever.
  const late = Math.max(night - 12, 0) * 0.03;
  return {
    ...rest,
    slack: Math.max(first - night * each, least) * Math.max(1 - late, 0.5),
    still: level === 0 && night === 0,
    needs: Math.min(2 + Math.ceil((night + ahead) * 0.55), 7),
    surges: knows('surge') ? 0.45 : 0,
    knocks: knows('neighbour') ? 0.4 : 0,
    met,
    news: NEWS[night + ahead] ?? null,
  };
}
