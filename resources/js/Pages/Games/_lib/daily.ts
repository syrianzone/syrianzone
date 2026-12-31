import { SYRIA_TIMEZONE } from '@/Domain/geography/syria';
import { WINNABLE } from './solitaireDeals';

// The deal of the day: the same one for everybody, by the calendar in Damascus,
// and how many days in a row somebody has finished it on this device.

const KEY = 'sz-games-daily';
/** Days kept: enough for a long run without growing for ever. */
const KEPT = 400;

const DAY = new Intl.DateTimeFormat('en-CA', { timeZone: SYRIA_TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit' });

/** The day in Damascus, as `2026-12-25`. */
export const damascusDay = (now = new Date()): string => DAY.format(now);

const count = (day: string): number => Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000);
const before = (day: string): string => new Date((count(day) - 1) * 86_400_000).toISOString().slice(0, 10);

/** The number of a day's deal. The step has no factor in common with the list, so every deal comes up before one comes back. */
export const dailyDeal = (day: string): number => WINNABLE[(count(day) * 1_009) % WINNABLE.length];

export interface Daily {
  /** Today's time in seconds, or null while it is not finished. */
  today: number | null;
  /** Days in a row up to today, or up to yesterday while today is still open. */
  days: number;
}

function read(): Record<string, number> {
  try {
    const kept: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? '{}');
    if (typeof kept !== 'object' || kept === null) return {};
    return Object.fromEntries(Object.entries(kept).filter((entry): entry is [string, number] => typeof entry[1] === 'number'));
  } catch {
    return {};
  }
}

function summed(kept: Record<string, number>, today: string): Daily {
  let days = 0;
  for (let day = (today in kept) ? today : before(today); day in kept; day = before(day)) days += 1;
  return { today: kept[today] ?? null, days };
}

export const readDaily = (today = damascusDay()): Daily => summed(read(), today);

/** Keep a finished deal of the day, with the shorter time when it is played again. */
export function recordDaily(day: string, seconds: number): Daily {
  const kept = read();
  const next = Object.fromEntries(
    Object.entries({ ...kept, [day]: Math.min(seconds, kept[day] ?? Infinity) })
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-KEPT),
  );
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // private mode: the day still counts for this visit
  }
  return summed(next, day);
}

/** «3 أيام ورا بعض», once there are two. */
export function daysText(days: number): string | null {
  if (days < 2) return null;
  if (days === 2) return 'يومين ورا بعض';
  return days <= 10 ? `${days} أيام ورا بعض` : `${days} يوم ورا بعض`;
}
