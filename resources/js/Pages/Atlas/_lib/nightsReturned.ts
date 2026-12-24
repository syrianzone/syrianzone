import { periodAr } from '@/Domain/atlas/datasets';
import { monthAfter, monthsBetween, TOWNS_PAGE, type Town } from '@/Domain/atlas/towns';
import { formatArabicCount } from '@/Lib/arabicCount';
import { formatCompactText, formatNumber } from '@/Lib/number';
import { fillNightsCopy, nightsCopy } from './nightsCopy';
import { skyUrl } from './nightsSky';

/**
 * «أضواء عادت» on `/atlas/nights`: the towns of `/atlas/my-town` whose light
 * came back, by month. `relight()` in `scripts/atlas/build-towns.mjs` decides
 * which they are.
 */
const newest = TOWNS_PAGE.lights.nights[TOWNS_PAGE.lights.nights.length - 1].ym;
export const NEWEST_RETURN = monthsBetween(TOWNS_PAGE.since, newest);
/** Every month from the first returns to the newest night. A step of the view is an index in it. */
export const RETURN_MONTHS = Array.from({ length: NEWEST_RETURN + 1 }, (_, step) => monthAfter(TOWNS_PAGE.since, step));

/** The towns whose light came back and where people live, largest first. */
export const relitTowns = (towns: readonly Town[]): Town[] =>
  towns.filter((town) => town.relit && town.population > 0).sort((a, b) => b.population - a.population);

/** Those that were back by a month, in one governorate or in all. */
export const backAt = (relit: readonly Town[], step: number, gov?: string): Town[] =>
  relit.filter((town) => town.relit && town.relit.monthsAfter <= step && (!gov || town.governorateId === gov));

const townsText = (count: number, two = 'بلدتين') => formatArabicCount(count, { one: 'بلدة واحدة', two, few: 'بلدات وقرى', many: 'بلدة وقرية' });

export function returnedHeadline(count: number, step: number, place?: string): string {
  const template = count === 0 ? nightsCopy.returnedNone : place ? nightsCopy.returnedHeadlineIn : nightsCopy.returnedHeadline;
  return fillNightsCopy(template, { towns: townsText(count), place: place ?? nightsCopy.skySyria, month: periodAr(RETURN_MONTHS[step]) });
}

/** The people who live in these towns. The survey is an estimate, so two figures of it are enough. */
export function returnedPeople(towns: readonly Town[]): string {
  const people = Number(towns.reduce((sum, town) => sum + town.population, 0).toPrecision(2));
  const counted = people >= 1e6
    ? `${formatCompactText(people)} شخص`
    : formatArabicCount(people, { one: 'شخص واحد', two: 'شخصين', few: 'أشخاص', many: 'شخصًا', hundred: 'شخص' }).replace(/^\d+/, formatNumber(people));
  return fillNightsCopy(towns.length === 2 ? nightsCopy.returnedPeopleTwo : nightsCopy.returnedPeople, { people: counted });
}

/** What one month brought, largest town first; nothing in a month without any. */
export function returnedNews(back: readonly Town[], step: number): string | undefined {
  const [first, second, ...more] = back.filter((town) => town.relit?.monthsAfter === step);
  if (!first) return undefined;
  if (more.length > 0) return fillNightsCopy(nightsCopy.returnedNewsMore, { town: first.name, count: more.length === 1 ? 'بلدتين' : more.length + 1 });
  return fillNightsCopy(second ? nightsCopy.returnedNewsTwo : nightsCopy.returnedNews, { town: first.name, other: second?.name });
}

/** What a month's bar says: the month, and how many towns were back by then. */
export const returnedMonth = (step: number, count: number): string =>
  count === 0 ? periodAr(RETURN_MONTHS[step]) : fillNightsCopy(nightsCopy.returnedMonth, { month: periodAr(RETURN_MONTHS[step]), towns: townsText(count, 'بلدتان') });

export const isReturnedLink = (params: URLSearchParams): boolean => params.get('view') === 'returned';

/** The month an address names, or the newest. */
export function returnedStep(params: URLSearchParams): number {
  const step = RETURN_MONTHS.indexOf(params.get('month') ?? '');
  return step < 0 ? NEWEST_RETURN : step;
}

/** The address of the view. The newest month is left out, so that a link keeps showing the newest one. */
export function returnedUrl(href: string, { gov, step = NEWEST_RETURN }: { gov?: string; step?: number }): string {
  const url = new URL(skyUrl(href, { gov }));
  url.searchParams.set('view', 'returned');
  if (step < NEWEST_RETURN) url.searchParams.set('month', RETURN_MONTHS[step]);
  return url.href;
}
