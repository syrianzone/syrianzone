import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import atlasMap from '../../../data/atlas-map.json';
import rules from '../../../data/news-map.json';
import townsFile from '../../../data/atlas-towns.json';
import { readTowns } from '@/Domain/atlas/towns';
import { readAddress, writeAddress } from './address';
import { aroundTown, ATLAS_PROJECTION, kmBetween, pointsAround, searchPlaces, SYRIA, toMapTown, type Where } from './places';
import { countrywide, knownStories, selectStories, spotsOf, totalsOf, widerPeriod, withFresh, type View } from './select';
import { postId, readStory, storyAsOf } from './story';
import { readTales, shownSteps, stepIndex } from './tales';
import { testStory } from './testStory';
import { barCount, clockText, dayNumber, daysBetween, everything, isoDay, lastDay, lastDays, momentText, monthDays, monthOf, movedOn, periodText, readingAt, shortPeriodText, yearOf, yearPeriod, yearsOf, type Period } from './time';
import { ministriesIn, TOPICS } from './topics';
import type { ApiStory } from './types';
import { changesTitle, countOf, exactness, newsCount, onePerSource, placeText, roundedDown, sourceLinkText } from './words';

const reading = readingAt('2026-12-28T01:21');
const towns = readTowns(townsFile);
const view = (part: Partial<View> = {}): View => ({ where: SYRIA, period: lastDays(7, reading), topics: [], mark: null, total: null, added: [], ...part });
const bundled = (JSON.parse(readFileSync('resources/data/news-stories.json', 'utf8')).stories as Partial<ApiStory>[]).map((story) =>
  readStory({ short: null, number: null, places: [], audience: null, abroad: [], steps: [], follows: null, total: null, road: null, detour: null, ...story } as ApiStory));

describe('the days', () => {
  it('counts from the victory, in Damascus', () => {
    expect(dayNumber('2024-12-08T12:00')).toBe(0.5);
    expect(isoDay(dayNumber('2026-12-28'))).toBe('2026-12-28');
    expect(clockText('2026-12-28T00:05')).toBe('12:05 صباحاً');
    expect(clockText('2026-12-28T21:09')).toBe('9:09 مساءً');
  });

  it('says a period in words', () => {
    const on = (first: string, last = first) => daysBetween(dayNumber(first), dayNumber(last));
    expect(periodText(lastDay(reading), reading)).toBe('آخر 24 ساعة حتى 28 كانون الأول، 1:21 صباحاً');
    expect(periodText(on('2026-12-20', '2026-12-27'), reading)).toBe('20 إلى 27 كانون الأول');
    expect(periodText(on('2025-03-01', '2026-01-02'), reading)).toBe('1 آذار 2025 إلى 2 كانون الثاني');
    expect(shortPeriodText(everything(reading), reading)).toBe('منذ النصر');
    expect(shortPeriodText(on('2025-03-01', '2026-01-02'), reading)).toBe('1/3/2025 – 2/1/2026');
    expect(shortPeriodText(on('2026-12-27'), reading)).toBe('27 كانون الأول');
  });

  it('moves the latest periods on with newer news and leaves chosen days alone', () => {
    const next = readingAt('2026-12-29T08:00');
    expect(movedOn(everything(reading), reading, next)).toEqual(everything(next));
    expect(movedOn(lastDays(7, reading), reading, next).end).toBe(next.days);
    const chosen = daysBetween(10, 12);
    expect(movedOn(chosen, reading, next)).toBe(chosen);
  });

  it('gives a day its hours, and two years their weeks', () => {
    expect(barCount(lastDay(reading))).toBe(24);
    expect(barCount(everything(reading))).toBe(Math.ceil(reading.days / 7));
    expect(momentText(reading.now - 0.5, lastDay(reading), reading)).toBe('1:21 مساءً');
    const december = monthDays(monthOf(reading.days - 1));
    expect([december.title, december.lead, december.days.length]).toEqual(['كانون الأول 2026', 3, 31]);
  });
});

describe('a story', () => {
  it('is told as it was known on an earlier day', () => {
    const story = testStory({ told: [['2026-09-01T10:00', 'started'], ['2026-11-05T10:00', 'open']], number: { value: 120, unit: 'home' } });
    expect(storyAsOf(story, dayNumber('2026-10-01'))).toMatchObject({ mark: 'started', title: 'الخبر 1', number: null });
    expect(storyAsOf(story, dayNumber('2026-08-01'))).toBeNull();
    expect(storyAsOf(story, reading.days)).toBe(story);
  });

  it('has an address of its own, also when two channels use one number', () => {
    expect(postId('https://sana.sy/locals/2676771/')).toBe('2676771');
    expect(postId('https://t.me/sana_gov/185603')).toBe('185603');
    expect(postId('https://t.me/HomsGov1/9202')).toBe('HomsGov1-9202');
    expect(new Set(bundled.map((story) => postId(story.link))).size).toBe(bundled.length);
  });

  it('goes on in the stories that follow it', () => {
    const first = testStory({ link: 'https://t.me/sana_gov/10', told: [['2025-03-01T09:00', 'started']] });
    const second = testStory({ link: 'https://t.me/sana_gov/20', told: [['2026-10-08T09:00', 'open']], follows: first.link });
    const other = testStory({ link: 'https://t.me/sana_gov/300', told: [['2026-10-08T09:00', 'open']] });
    const tales = readTales([second, other, first]);
    expect(tales.steps(first).map((step) => step.mark)).toEqual(['started', 'open']);
    expect(stepIndex(tales.steps(second), second.link)).toBe(1);
    expect(tales.steps(other)).toHaveLength(1);
  });

  it('shows a long tale by its ends and its turns', () => {
    const marks = ['started', 'started', 'started', 'stopped', 'started', 'started', 'started', 'open'] as const;
    const steps = marks.map((mark, i) => ({ link: String(i), links: [String(i)], toldAt: '', at: i * 10, mark, title: '' }));
    expect(shownSteps(steps, 1)).toEqual([0, 1, 2, 4, 7]);
    expect(shownSteps(steps.slice(0, 6), 0)).toHaveLength(6);
  });
});

describe('what is chosen', () => {
  const near = testStory({ link: 'https://t.me/sana_gov/1' });
  const far = testStory({ link: 'https://t.me/sana_gov/22', places: [{ name: 'حلب', governorate: 'aleppo', country: null, at: [37.15, 36.2] }], thing: 'school', told: [['2026-12-27T20:00', 'needed']] });
  const students = testStory({ link: 'https://t.me/sana_gov/333', reach: 'country', places: [], audience: 'edu', thing: 'uni', told: [['2026-12-26T20:00', 'announced']] });
  const berlin = testStory({ link: 'https://t.me/sana_gov/4444', reach: 'abroad', audience: 'abroad', thing: 'gate', places: [{ name: 'برلين', governorate: null, country: 'de', at: [13.4, 52.5] }], told: [['2026-12-25T20:00', 'open']] });
  const all = [far, students, berlin, near];
  const links = (part: Partial<View>) => selectStories(all, view({ period: lastDays(92, reading), ...part }), reading).map((story) => all.indexOf(story));
  const ghadfa: Where = { kind: 'town', code: 'C1', name: 'الغدفة', governorate: 'idlib', at: [36.72, 35.72] };

  it('narrows by place, subject, state and time together', () => {
    expect(links({})).toEqual([0, 1, 2, 3]);
    expect(links({ period: lastDay(reading) })).toEqual([0]);
    expect(links({ where: { kind: 'governorate', id: 'idlib' } })).toEqual([3]);
    expect(links({ topics: ['edu'] })).toEqual([0, 1]);
    expect(links({ topics: ['abroad'] })).toEqual([2]);
    expect(links({ topics: ['roads', 'water'], mark: 'open' })).toEqual([2, 3]);
    expect(links({ where: { kind: 'abroad', country: 'de' } })).toEqual([2]);
    expect(links({ where: { kind: 'abroad', country: 'fr' } })).toEqual([]);
  });

  it('counts around a town only what is near it, nearest first', () => {
    expect(links({ where: ghadfa })).toEqual([3]);
    const beside = testStory({ link: 'https://t.me/sana_gov/55', places: [{ name: 'أبو الظهور', governorate: 'idlib', country: null, at: [36.95, 35.72] }], thing: 'water', told: [['2026-12-28T00:30', 'open']] });
    expect(selectStories([beside, ...all], view({ period: lastDays(92, reading), where: ghadfa }), reading)).toEqual([near, beside]);
    expect(countrywide(all, view({ where: ghadfa }), reading)).toEqual([students]);
    expect(links({ where: ghadfa, added: [students.link] })).toEqual([3, 1]);
  });

  it('offers a longer time only when it has something', () => {
    expect(widerPeriod(all, view({ period: lastDay(reading), topics: ['water'] }), reading)).toEqual({ span: 92, count: 1 });
    expect(widerPeriod(all, view({ topics: ['health'] }), reading)).toBeNull();
  });

  it('offers a longer time only when all its news has arrived', () => {
    const old = [testStory({ told: [['2025-03-01T10:00', 'open']] })];
    expect(widerPeriod(old, view(), reading)).toEqual({ span: reading.days, count: 1 });
    expect(widerPeriod(old, view(), reading, reading.days - 92)).toBeNull();
  });

  it('takes fresh news in: a story that grew stands once, and one that was taken off the last days is gone', () => {
    const [quiet, grows, hidden] = [
      testStory({ link: 'https://t.me/a/1', told: [['2026-11-01T10:00', 'open']] }),
      testStory({ link: 'https://t.me/a/22', told: [['2026-11-20T10:00', 'started']] }),
      testStory({ link: 'https://t.me/a/333', told: [['2026-12-27T10:00', 'open']] }),
    ];
    const grown = { ...testStory({ link: 'https://t.me/a/4444', told: [['2026-12-28T10:00', 'open']] }) };
    const fresh = [{ ...grown, steps: [...grows.steps, ...grown.steps] }];
    expect(withFresh([hidden, grows, quiet], fresh, dayNumber('2026-12-20'))).toEqual([...fresh, quiet]);
  });

  it('puts dots only on exact places', () => {
    expect(spotsOf(all, view()).map((spot) => spot.name)).toEqual(['حلب', 'الغدفة']);
    expect(spotsOf(all, view({ where: { kind: 'abroad', country: null } })).map((spot) => spot.name)).toEqual(['برلين']);
  });

  it('adds up the totals that people confirmed', () => {
    const known = knownStories(bundled, everything(reading), reading);
    expect(totalsOf(known, view({ period: everything(reading) }), reading)).toEqual([
      { what: 'water', count: 1_013_000 }, { what: 'home', count: 7_824 }, { what: 'school', count: 453 },
    ]);
  });
});

describe('places', () => {
  it('puts the site\'s towns on the earth with the atlas\'s own projection', () => {
    expect(ATLAS_PROJECTION).toEqual(atlasMap.projection);
    const rastan = toMapTown(towns.find((town) => town.name === 'الرستن')!);
    expect(kmBetween(rastan.at, [36.732, 34.927])).toBeLessThan(2);
  });

  it('finds the same distance to every side', () => {
    for (const point of pointsAround([36.7, 35.7], 50)) expect(kmBetween([36.7, 35.7], point)).toBeCloseTo(50, 0);
  });

  it('finds governorates, countries, their cities and towns by any of their names', () => {
    const first = (query: string) => searchPlaces(query, towns, 50)[0];
    expect(first('حمص').where).toEqual({ kind: 'governorate', id: 'homs' });
    expect(first('المانيا').where).toEqual({ kind: 'abroad', country: 'de' });
    expect(first('أمريكا').where).toEqual({ kind: 'abroad', country: 'us' });
    expect(first('إسطنبول')).toMatchObject({ detail: 'تركيا', where: { kind: 'abroad', country: 'tr' } });
    expect(first('كوباني').name).toBe('عين العرب');
    expect(searchPlaces('', towns, 50)).toHaveLength(16);
  });
});

describe('a year', () => {
  const later = readingAt('2027-01-02T10:00');

  it('begins with the victory, holds a whole year, and grows with the news', () => {
    expect(yearsOf(reading)).toEqual([2024, 2025, 2026]);
    expect(yearPeriod(2024, reading)).toEqual(daysBetween(0, 23));
    expect(yearPeriod(2025, reading).span).toBe(365);
    expect(periodText(yearPeriod(2025, reading), reading)).toBe('عام 2025');
    expect(movedOn(yearPeriod(2026, reading), reading, later)).toEqual(yearPeriod(2026, later));
    expect(yearPeriod(2026, later).span).toBe(365);
  });

  it('is in the address, and is not mixed up with days that were chosen one by one', () => {
    const write = (period: Period) => writeAddress(view({ period }), null, reading);
    expect(write(yearPeriod(2025, reading))).toBe('?s=2025');
    expect(readAddress('?s=2025', reading).period).toEqual(yearPeriod(2025, reading));
    expect(readAddress('?s=2031', reading).period).toEqual(lastDay(reading));
    expect(yearOf(daysBetween(30, 40), reading)).toBeNull();
  });
});

describe('the address', () => {
  it('opens what it was written from', () => {
    const rastan = aroundTown(toMapTown(towns.find((town) => town.name === 'الرستن')!));
    const read = (search: string) => readAddress(search, reading);
    const write = (part: Partial<View>, story: string | null = null) => writeAddress(view({ period: lastDay(reading), ...part }), story, reading);
    expect(write({})).toBe('');
    expect(read('')).toEqual({ where: SYRIA, town: null, period: lastDay(reading), topics: [], mark: null, total: null, story: null });
    const homs = write({ where: { kind: 'governorate', id: 'homs' }, period: everything(reading), topics: ['edu', 'water'] }, 'HomsGov1-9202');
    expect(homs).toBe('?in=homs&s=all&x=edu.water&p=HomsGov1-9202');
    expect(read(homs)).toMatchObject({ where: { id: 'homs' }, period: everything(reading), topics: ['edu', 'water'], story: 'HomsGov1-9202' });
    expect(read(write({ where: rastan })).town).toBe(rastan.kind === 'town' ? rastan.code : '');
    expect(read(write({ period: daysBetween(10, 12) })).period).toEqual(daysBetween(10, 12));
    expect(write({ period: daysBetween(10, 10) })).toBe(`?d=${isoDay(10)}`);
  });

  it('keeps the chosen state and total: a shared list opens with the same news', () => {
    for (const part of [{ mark: 'stopped' }, { total: 'water' }] as const) {
      const { mark, total } = readAddress(writeAddress(view(part), null, reading), reading);
      expect({ mark, total }).toEqual({ mark: null, total: null, ...part });
    }
  });

  it('ignores what it does not know', () => {
    expect(readAddress('?in=constructor&out=zz&d=2030-01-01&x=nothing&t=1,2&m=constructor&c=people', reading)).toEqual(readAddress('', reading));
  });
});

describe('words', () => {
  it('counts in correct Arabic', () => {
    expect([1, 2, 3, 11, 100, 103].map(newsCount)).toEqual(['خبر واحد', 'خبران', '3 أخبار', '11 خبراً', '100 خبر', '103 أخبار']);
    expect(changesTitle(7, { kind: 'governorate', id: 'homs' })).toBe('7 تغيّرات معلنة في حمص');
    expect(countOf(350, 'home')).toBe('350 منزلاً');
    expect([1_013_000, 45_900, 7_824].map(roundedDown)).toEqual(['1 مليون', '45 ألف', '7,824']);
  });

  it('says who announced it, and how exactly the place was named', () => {
    expect(sourceLinkText('https://t.me/HomsGov1/1')).toBe('إعلان محافظة حمص');
    expect(sourceLinkText('https://t.me/AlekhbariahSY/1')).toBe('الخبر في قناة الإخبارية السورية');
    expect(sourceLinkText('https://sana.sy/locals/1/')).toBe('الخبر على سانا');
    expect(onePerSource(['https://t.me/sana_gov/1', 'https://t.me/IdlibGov1/2', 'https://sana.sy/locals/3/'])).toEqual(['https://t.me/IdlibGov1/2', 'https://sana.sy/locals/3/']);
    expect(exactness(testStory())).toBe('المصدر ذكر المكان: الغدفة. الشوارع والبيوت المضاءة توضيحية');
    expect(placeText(testStory(), SYRIA)).toBe('الغدفة، إدلب');
  });

  it('knows a ministry of ours from another country\'s', () => {
    const titled = (title: string) => ministriesIn(testStory({ title })).map((link) => link.href);
    expect(titled('وزير الصحة يفتتح مشفى')).toEqual(['/ministries/health']);
    expect(titled('لقاء مع وزير الصحة التركي')).toEqual([]);
  });

  it('has a subject for everything the news is about', () => {
    expect(rules.things.filter((thing) => !TOPICS.some((topic) => topic.things.includes(thing)))).toEqual([]);
  });

  it('has words for every bundled story', () => {
    for (const story of bundled) for (const text of [placeText(story, SYRIA), exactness(story), sourceLinkText(story.link)]) expect(text, story.link).not.toMatch(/undefined|null|NaN/);
  });
});
