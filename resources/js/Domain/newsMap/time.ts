import { SYRIAN_MONTHS_AR } from '@/Lib/syrian-date';

/** The news begins on the day of the victory. Every moment is counted in days from here, on Damascus' clock. */
export const FIRST_DAY = '2024-12-08';
const DAY = 86_400_000;
const START = Date.parse(FIRST_DAY);

export const THREE_MONTHS = 92;
/** A longer time than this is drawn week by week under the map. */
const WEEKLY = 120;

/** `2024-12-08T12:00` → 0.5. */
export function dayNumber(moment: string): number {
  const day = Math.round((Date.parse(moment.slice(0, 10)) - START) / DAY);
  const [hours, minutes] = moment.length > 10 ? moment.slice(11, 16).split(':').map(Number) : [0, 0];
  return day + (hours * 60 + minutes) / 1440;
}

export const dateOf = (day: number) => new Date(START + Math.floor(day) * DAY);
export const isoDay = (day: number) => dateOf(day).toISOString().slice(0, 10);

/** How far the news reaches: the moment the sources were last read, and the number of days until then. */
export interface Reading {
  readAt: string;
  now: number;
  days: number;
}

export function readingAt(readAt: string): Reading {
  const now = dayNumber(readAt);
  return { readAt, now, days: Math.floor(now) + 1 };
}

/**
 * The chosen time: `span` days that finish before day `end`. `rolling` is the
 * last 24 hours, which move with the clock and not with midnight.
 */
export interface Period {
  span: number;
  end: number;
  rolling: boolean;
}

export const lastDay = (reading: Reading): Period => ({ span: 1, end: reading.days, rolling: true });
export const lastDays = (span: number, reading: Reading): Period => (span === 1 ? lastDay(reading) : { span, end: reading.days, rolling: false });
export const everything = (reading: Reading): Period => lastDays(reading.days, reading);
export const daysBetween = (first: number, last: number): Period => ({ span: last - first + 1, end: last + 1, rolling: false });

export const endOf = (period: Period, reading: Reading) => (period.rolling ? reading.now : period.end);
export const startOf = (period: Period, reading: Reading) => endOf(period, reading) - period.span;

/** Whether the period ends with the newest news, so that it moves on when news arrives. */
export const isLatest = (period: Period, reading: Reading) => period.end === reading.days && (period.rolling || period.span > 1);

export interface Preset {
  span: number;
  label: string;
}

export const presets = (reading: Reading): Preset[] => [
  { span: 1, label: 'آخر 24 ساعة' },
  { span: 7, label: '7 أيام' },
  { span: THREE_MONTHS, label: '3 أشهر' },
  { span: reading.days, label: 'منذ النصر' },
];

export function presetOf(period: Period, reading: Reading): Preset | null {
  if (period.end !== reading.days || (period.span === 1 && !period.rolling)) return null;
  return presets(reading).find((preset) => preset.span === period.span) ?? null;
}

/** The years of the news, the first one from the victory on. */
export function yearsOf(reading: Reading): number[] {
  const [first, last] = [dateOf(0).getUTCFullYear(), dateOf(reading.days - 1).getUTCFullYear()];
  return Array.from({ length: last - first + 1 }, (_, i) => first + i);
}

/** A whole year, or what the news has of it. */
export const yearPeriod = (year: number, reading: Reading): Period =>
  daysBetween(Math.max(0, dayNumber(`${year}-01-01`)), Math.min(reading.days - 1, dayNumber(`${year}-12-31`)));

export const yearOf = (period: Period, reading: Reading): number | null =>
  period.rolling || period.span === 1 ? null : yearsOf(reading).find((year) => {
    const whole = yearPeriod(year, reading);
    return whole.end === period.end && whole.span === period.span;
  }) ?? null;

/** The same period after newer news was read: "the last week" moves on, this year grows, a chosen date stays. */
export function movedOn(period: Period, before: Reading, after: Reading): Period {
  if (!isLatest(period, before)) return period;
  const year = yearOf(period, before);
  if (year !== null) return yearPeriod(year, after);
  return period.span === before.days ? everything(after) : lastDays(period.span, after);
}

/** «9 أيار», with the year when it is not the year of the newest news. */
export function dayText(day: number, reading: Reading): string {
  const date = dateOf(day);
  const text = `${date.getUTCDate()} ${SYRIAN_MONTHS_AR[date.getUTCMonth()]}`;
  return date.getUTCFullYear() === dateOf(reading.days - 1).getUTCFullYear() ? text : `${text} ${date.getUTCFullYear()}`;
}

/** `9/5/2025`, for the narrow places where a month's name does not fit. */
export function numericDay(day: number, withYear = true): string {
  const date = dateOf(day);
  return `${date.getUTCDate()}/${date.getUTCMonth() + 1}${withYear ? `/${date.getUTCFullYear()}` : ''}`;
}

/** `2026-12-28`, the day it is now in Damascus. */
export const todayInDamascus = (now = new Date()): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Damascus' }).format(now);

/** «9:09 مساءً» */
export function clockText(moment: string): string {
  const [hours, minutes] = moment.slice(11, 16).split(':').map(Number);
  return `${hours % 12 || 12}:${String(minutes).padStart(2, '0')} ${hours < 12 ? 'صباحاً' : 'مساءً'}`;
}

function hourText(at: number): string {
  const minutes = Math.round(at * 1440) % 1440;
  return clockText(`0000-00-00T${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`);
}

/** The chosen days in words; a month shared by both ends is written once. */
export function periodText(period: Period, reading: Reading): string {
  if (period.rolling) return `آخر 24 ساعة حتى ${dayText(reading.days - 1, reading)}، ${clockText(reading.readAt)}`;
  const year = yearOf(period, reading);
  if (year !== null) return `عام ${year}`;
  const first = dayText(period.end - period.span, reading);
  const last = dayText(period.end - 1, reading);
  if (period.span === 1) return last;
  const month = (text: string) => text.slice(text.indexOf(' '));
  return month(first) === month(last) ? `${first.split(' ')[0]} إلى ${last}` : `${first} إلى ${last}`;
}

/** The same days, short enough for the bar under the map. */
export function shortPeriodText(period: Period, reading: Reading): string {
  const preset = presetOf(period, reading);
  if (preset) return preset.label;
  const whole = yearOf(period, reading);
  if (whole !== null) return `عام ${whole}`;
  const [first, last] = [period.end - period.span, period.end - 1];
  const year = (day: number) => dateOf(day).getUTCFullYear();
  const now = year(last) === year(reading.days - 1);
  if (period.span === 1) return now ? dayText(last, reading) : numericDay(last);
  if (now && monthOf(first) === monthOf(last)) return `${dateOf(first).getUTCDate()} – ${dayText(last, reading)}`;
  return `${numericDay(first, year(first) !== year(last))} – ${numericDay(last, !now || year(first) !== year(last))}`;
}

/** How many bars stand under the map: hours for one day, days, or weeks. */
export function barCount(period: Period): number {
  if (period.span === 1) return 24;
  return period.span > WEEKLY ? Math.ceil(period.span / 7) : period.span;
}

/** The moment at the end of a bar. */
export const barEnd = (bar: number, period: Period, reading: Reading) => startOf(period, reading) + ((bar + 1) / barCount(period)) * period.span;

/** What the slider under the map says at a moment before the end of the period. */
export function momentText(moment: number, period: Period, reading: Reading): string {
  if (moment >= endOf(period, reading)) return shortPeriodText(period, reading);
  return period.span === 1 ? hourText(moment) : dayText(Math.min(reading.days - 1, Math.ceil(moment) - 1), reading);
}

/** The days of a month for the calendar, Saturday first: null before the first day and for days without news. */
export function monthDays(month: number): { title: string; lead: number; days: number[] } {
  const year = Math.floor(month / 12);
  const index = month % 12;
  const first = Math.round((Date.UTC(year, index, 1) - START) / DAY);
  const length = new Date(Date.UTC(year, index + 1, 0)).getUTCDate();
  return {
    title: `${SYRIAN_MONTHS_AR[index]} ${year}`,
    lead: (dateOf(first).getUTCDay() + 1) % 7,
    days: Array.from({ length }, (_, i) => first + i),
  };
}

export const monthOf = (day: number) => dateOf(day).getUTCFullYear() * 12 + dateOf(day).getUTCMonth();
