import type { LngLat, Mark, Place, Story, TotalKind } from './types';
import { barCount, endOf, startOf, THREE_MONTHS, type Period, type Reading } from './time';
import { abroadPlaces, AROUND_KM, isAbroad, kmTo, type Where } from './places';
import { isAbout, MARKS, TOPICS, type TopicId } from './topics';
import { storyAsOf } from './story';

/** Everything the reader has chosen. The map, the list, the totals, the picture and the address all follow it. */
export interface View {
  where: Where;
  period: Period;
  topics: TopicId[];
  mark: Mark | null;
  total: TotalKind | null;
  /** News for all of Syria that was added under a place by a press. */
  added: readonly string[];
}

/** A post that names this many governorates is for the whole country, not for each of them. */
const COUNTRYWIDE = 9;

export const newestAt = (story: Story) => story.steps.at(-1)!.at;

/** The last week and month count whole days; only the last 24 hours move with the clock. */
const periodStart = (period: Period, reading: Reading) => (period.span === 1 ? startOf(period, reading) : period.end - period.span);

export const isInTime = (story: Story, period: Period, reading: Reading) => newestAt(story) >= periodStart(period, reading);

export function isHere(story: Story, where: Where): boolean {
  switch (where.kind) {
    case 'governorate': return story.places.some((place) => place.governorate === where.id);
    // Only what is truly near counts; news that names the governorate alone is one press away.
    case 'town': return kmTo(story, where.at) <= AROUND_KM;
    case 'abroad': {
      const places = abroadPlaces(story);
      return isAbroad(story) && (where.country === null || places.some((place) => place.country === where.country) || (story.audience === 'abroad' && places.length === 0));
    }
    default: return true;
  }
}

const topicsOf = (chosen: readonly TopicId[]) => TOPICS.filter((topic) => chosen.includes(topic.id));
export const isWanted = (story: Story, chosen: readonly TopicId[]) => chosen.length === 0 || topicsOf(chosen).some((topic) => isAbout(story, topic));
const isMarked = (story: Story, mark: Mark | null) => mark === null || story.mark === mark;
const isCounted = (story: Story, total: TotalKind | null) => total === null || (story.total?.what === total && story.mark === 'open');

export const passes = (story: Story, view: View, reading: Reading) =>
  isInTime(story, view.period, reading)
  && (isHere(story, view.where) || view.added.includes(story.link))
  && isWanted(story, view.topics)
  && isMarked(story, view.mark)
  && isCounted(story, view.total);

/** The stories as they were known at the end of the period. */
export const knownStories = (stories: readonly Story[], period: Period, reading: Reading): readonly Story[] =>
  period.end === reading.days ? stories : stories.flatMap((story) => storyAsOf(story, period.end) ?? []).sort((a, b) => b.at - a.at);

/** The stories on the page: newest first, or nearest first around a town. */
export function selectStories(known: readonly Story[], view: View, reading: Reading): Story[] {
  const chosen = known.filter((story) => passes(story, view, reading));
  if (view.where.kind !== 'town') return chosen;
  const center = view.where.at;
  const distance = new Map(chosen.map((story) => [story, Math.min(999, kmTo(story, center))]));
  return chosen.sort((a, b) => distance.get(a)! - distance.get(b)!);
}

/** The stories after a new reading, which tells everything from the day `from` on: a story that grew has a new link. */
export function withFresh(held: readonly Story[], fresh: readonly Story[], from: number): Story[] {
  const told = new Set(fresh.flatMap((story) => story.steps.map((step) => step.link)));
  return [...fresh, ...held.filter((story) => newestAt(story) < from && !story.steps.some((step) => told.has(step.link)))];
}

/** The next longer time that has something for this place, these subjects and this state, among those whose news has all arrived. */
export function widerPeriod(stories: readonly Story[], view: View, reading: Reading, loadedFrom = 0): { span: number; count: number } | null {
  const { period } = view;
  for (const span of [7, THREE_MONTHS, reading.days]) {
    if ((span <= period.span && period.end === reading.days) || reading.days - span < loadedFrom) continue;
    const count = stories.filter((story) => newestAt(story) >= reading.days - span && isHere(story, view.where) && isWanted(story, view.topics) && isMarked(story, view.mark)).length;
    if (count > 0) return { span, count };
  }
  return null;
}

/** The shortest usual period that has news from a place. News from abroad is rarer, and one dot is not yet a map: at least five there. */
export function periodWithNews(stories: readonly Story[], view: View, reading: Reading): number | null {
  const least = view.where.kind === 'abroad' ? 5 : 1;
  const start = (span: number) => (span === 1 ? reading.now : reading.days) - span;
  return [1, 7, THREE_MONTHS, reading.days].find((span) => span >= view.period.span
    && stories.filter((story) => newestAt(story) >= start(span) && isHere(story, view.where) && isWanted(story, view.topics)).length >= least) ?? null;
}

/** What was announced for students, or for everybody abroad, holds in every town too. */
export function countrywide(known: readonly Story[], view: View, reading: Reading): Story[] {
  if (view.where.kind !== 'town' && view.where.kind !== 'governorate') return [];
  return known.filter((story) => story.reach === 'country' && isInTime(story, view.period, reading) && isWanted(story, view.topics) && isMarked(story, view.mark)
    && (story.audience === 'edu' || view.topics.includes('abroad')) && !view.added.includes(story.link));
}

/** How much was announced in the same time in the whole governorate of a town. */
export function inGovernorate(known: readonly Story[], view: View, reading: Reading): number {
  if (view.where.kind !== 'town') return 0;
  const where: Where = { kind: 'governorate', id: view.where.governorate };
  return known.filter((story) => passes(story, { ...view, where, total: null, added: [] }, reading)).length;
}

/** The closest story outside that distance, when nothing was announced inside it. */
export function nearestStory(known: readonly Story[], view: View): { story: Story; km: number } | null {
  if (view.where.kind !== 'town') return null;
  let best: { story: Story; km: number } | null = null;
  for (const story of known) {
    if (!isWanted(story, view.topics)) continue;
    const km = kmTo(story, view.where.at);
    if (km < 1000 && (!best || km < best.km)) best = { story, km };
  }
  return best;
}

export const TOTALS = ['water', 'home', 'school'] as const;

/** What came back to people: only numbers the announcements give, each read by a person first. */
export function totalsOf(known: readonly Story[], view: View, reading: Reading): { what: TotalKind; count: number }[] {
  return TOTALS
    .map((what) => ({ what, count: known.filter((story) => passes(story, { ...view, total: what, mark: null }, reading)).reduce((sum, story) => sum + story.total!.count, 0) }))
    .filter((total) => total.count > 0);
}

export const inEachGovernorate = (story: Story) => story.places.length < COUNTRYWIDE;

/** Whether the map shows the world: only when the reader asked for it. */
export const showsWorld = (view: View) => view.where.kind === 'abroad' || (view.where.kind === 'syria' && view.topics.length === 1 && view.topics[0] === 'abroad');

export interface Spot {
  key: string;
  name: string;
  governorate: string | null;
  country: string | null;
  at: LngLat;
  stories: Story[];
}

/** The dots of the map: every exact place with the stories told about it. */
export function spotsOf(chosen: readonly Story[], view: View): Spot[] {
  const spots = new Map<string, Spot>();
  const { where } = view;
  const world = showsWorld(view);
  const placesOf = (story: Story): Place[] => {
    if (world) return abroadPlaces(story).filter((place) => where.kind !== 'abroad' || where.country === null || place.country === where.country);
    if (story.reach !== 'town' && story.reach !== 'city') return [];
    return view.total ? story.places.slice(0, 1) : story.places;
  };
  for (const story of chosen) {
    for (const place of placesOf(story)) {
      if (where.kind === 'governorate' && place.governorate !== where.id) continue;
      if (where.kind === 'town' && kmTo({ ...story, road: null, places: [place] }, where.at) > AROUND_KM) continue;
      const key = place.at.join();
      const spot = spots.get(key) ?? { key, name: place.name, governorate: place.governorate, country: place.country, at: place.at, stories: [] };
      spot.stories.push(story);
      spots.set(key, spot);
    }
  }
  return [...spots.values()];
}

/** How many announcements stand behind each bar under the map. */
export function barsOf(chosen: readonly Story[], period: Period, reading: Reading): number[] {
  const bars = Array<number>(barCount(period)).fill(0);
  const from = startOf(period, reading);
  for (const story of chosen) {
    for (const step of story.steps) if (step.at >= from) bars[Math.min(bars.length - 1, Math.floor(((step.at - from) / period.span) * bars.length))]++;
  }
  return bars;
}

/** How many stories spoke on each day, for the calendar. */
export function countPerDay(stories: readonly Story[], view: View, reading: Reading): number[] {
  const days = Array<number>(reading.days).fill(0);
  for (const story of stories) {
    if (!isHere(story, view.where) || !isWanted(story, view.topics)) continue;
    const told = story.steps.filter((step) => view.mark === null || step.mark === view.mark).map((step) => Math.floor(step.at));
    for (const day of new Set(told)) if (day >= 0 && day < days.length) days[day]++;
  }
  return days;
}

/** What each picker says beside its choices: the news left with everything else chosen as it is. */
export function pickerCounts(known: readonly Story[], view: View, reading: Reading) {
  const here = known.filter((story) => isInTime(story, view.period, reading) && isHere(story, view.where));
  const marked = here.filter((story) => isMarked(story, view.mark));
  const wanted = here.filter((story) => isWanted(story, view.topics));
  return {
    all: marked.length,
    topics: Object.fromEntries(TOPICS.map((topic) => [topic.id, marked.filter((story) => isAbout(story, topic)).length])) as Record<TopicId, number>,
    marks: Object.fromEntries(MARKS.map(({ id }) => [id, wanted.filter((story) => story.mark === id).length])) as Record<Mark, number>,
  };
}
