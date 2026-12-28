import { GOVERNORATES_BY_ID } from '@/Domain/geography/governorates';
import { COUNTRY_BY_ID, SYRIA, type Where } from './places';
import { TOTALS, type View } from './select';
import { dayNumber, daysBetween, everything, isoDay, lastDay, lastDays, presetOf, THREE_MONTHS, yearOf, yearPeriod, yearsOf, type Period, type Reading } from './time';
import { isTopic, MARKS, type TopicId } from './topics';
import type { Mark, TotalKind } from './types';

/** What a link to the page says: the place, the days, the subjects, the state or the total, and an open story. */
export interface Address {
  where: Where;
  /** The town list is loaded later than the address is read. */
  town: string | null;
  period: Period;
  topics: TopicId[];
  mark: Mark | null;
  total: TotalKind | null;
  /** `postId` of the open story. */
  story: string | null;
}

const PERIODS: [string, (reading: Reading) => Period][] = [
  ['week', (reading) => lastDays(7, reading)],
  ['months', (reading) => lastDays(THREE_MONTHS, reading)],
  ['all', everything],
];

function readPeriod(query: URLSearchParams, reading: Reading): Period {
  const days = query.get('d')?.split('_') ?? [];
  if (days.length > 0 && days.length < 3 && days.every((day) => /^\d{4}-\d\d-\d\d$/.test(day))) {
    const [first, last] = [dayNumber(days[0]), dayNumber(days[days.length - 1])];
    if (first >= 0 && first <= last && last < reading.days) return daysBetween(first, last);
  }
  const year = yearsOf(reading).find((entry) => String(entry) === query.get('s'));
  if (year) return yearPeriod(year, reading);
  return PERIODS.find(([name]) => name === query.get('s'))?.[1](reading) ?? lastDay(reading);
}

/** Opens the page the way a shared link describes it; anything unknown in it is ignored. */
export function readAddress(search: string, reading: Reading): Address {
  const query = new URLSearchParams(search);
  const code = query.get('t');
  const governorate = query.get('in');
  const country = query.get('out');
  let where: Where = SYRIA;
  if (governorate && Object.hasOwn(GOVERNORATES_BY_ID, governorate)) where = { kind: 'governorate', id: governorate };
  else if (country === 'all') where = { kind: 'abroad', country: null };
  else if (country && Object.hasOwn(COUNTRY_BY_ID, country)) where = { kind: 'abroad', country };
  return {
    where,
    town: code && /^C\d+$/.test(code) ? code : null,
    period: readPeriod(query, reading),
    topics: (query.get('x') ?? '').split('.').filter(isTopic),
    mark: MARKS.find(({ id }) => id === query.get('m'))?.id ?? null,
    total: TOTALS.find((what) => what === query.get('c')) ?? null,
    story: query.get('p'),
  };
}

function periodQuery(period: Period, reading: Reading): [string, string] | null {
  const preset = presetOf(period, reading);
  const year = yearOf(period, reading);
  if (!preset && year !== null) return ['s', String(year)];
  if (!preset) return ['d', [period.end - period.span, period.end - 1].filter((day, i) => i === 0 || period.span > 1).map(isoDay).join('_')];
  if (preset.span === 1) return null;
  return ['s', preset.span === 7 ? 'week' : preset.span === THREE_MONTHS ? 'months' : 'all'];
}

/** `?in=homs&s=week`, or nothing for the page as it opens by itself. */
export function writeAddress(view: Omit<View, 'added'>, story: string | null, reading: Reading): string {
  const query = new URLSearchParams();
  const { where } = view;
  if (where.kind === 'governorate') query.set('in', where.id);
  if (where.kind === 'abroad') query.set('out', where.country ?? 'all');
  if (where.kind === 'town') query.set('t', where.code);
  const period = periodQuery(view.period, reading);
  if (period) query.set(...period);
  if (view.topics.length > 0) query.set('x', view.topics.join('.'));
  if (view.mark) query.set('m', view.mark);
  if (view.total) query.set('c', view.total);
  if (story) query.set('p', story);
  const text = query.toString();
  return text ? `?${text}` : '';
}
