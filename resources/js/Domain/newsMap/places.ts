import rules from '../../../data/news-map.json';
import { GOVERNORATES, GOVERNORATES_BY_ID } from '@/Domain/geography/governorates';
import { loadTowns, searchTowns, type Town } from '@/Domain/atlas/towns';
import { normalizeArabic } from '@/Lib/arabic';
import type { LngLat, Place, Story } from './types';

/** How far "around a town" reaches, in kilometres. */
export const AROUND_KM = 30;

/** Where the reader looks. `country: null` is everything outside Syria. */
export type Where =
  | { kind: 'syria' }
  | { kind: 'governorate'; id: string }
  | { kind: 'town'; code: string; name: string; governorate: string; at: LngLat }
  | { kind: 'abroad'; country: string | null };

export const SYRIA: Where = { kind: 'syria' };

/** A town with its place on the earth; the site's list keeps places on the atlas's own drawing. */
export interface MapTown {
  code: string;
  name: string;
  governorate: string;
  subdistrict: string;
  population: number;
  at: LngLat;
}

/** The projection of `resources/data/atlas-map.json` (a test keeps the two equal). */
export const ATLAS_PROJECTION = { minLon: 33.063, maxLat: 38.684, kx: 0.8200919564011359, scale: 109.9725335477821 };

const round = (value: number) => Math.round(value * 1e5) / 1e5;

/** Places the news calls by another name than the town list. */
const SAID_AS: Record<string, string> = { C5929: 'الطبقة' };

export function toMapTown(town: Town): MapTown {
  const { minLon, maxLat, kx, scale } = ATLAS_PROJECTION;
  return {
    code: town.code,
    name: SAID_AS[town.code] ?? town.name,
    governorate: town.governorateId,
    subdistrict: town.place,
    population: town.population,
    at: [round(town.x / scale / kx + minLon), round(maxLat - town.y / scale)],
  };
}

let towns: Promise<{ list: Town[]; onMap: MapTown[] }> | null = null;

/** The site's towns, largest first; a failed fetch can be tried again. */
export function loadMapTowns() {
  towns ??= loadTowns()
    .then((list) => ({ list, onMap: list.map(toMapTown).sort((a, b) => b.population - a.population) }))
    .catch((error: unknown) => {
      towns = null;
      throw error;
    });
  return towns;
}

const RADIAN = Math.PI / 180;
const KM_PER_DEGREE = 111.2;

export const kmBetween = (a: LngLat, b: LngLat) =>
  Math.hypot((a[0] - b[0]) * Math.cos(a[1] * RADIAN) * KM_PER_DEGREE, (a[1] - b[1]) * KM_PER_DEGREE);

/** The point at a distance and a direction (0 is north) from another. */
const pointFrom = (center: LngLat, km: number, angle: number): LngLat => [
  center[0] + (Math.sin(angle) * km) / KM_PER_DEGREE / Math.cos(center[1] * RADIAN),
  center[1] + (Math.cos(angle) * km) / KM_PER_DEGREE,
];

/** The points furthest north, east, south and west at a distance. */
export const pointsAround = (center: LngLat, km: number): LngLat[] => [0, 1, 2, 3].map((quarter) => pointFrom(center, km, (quarter * Math.PI) / 2));

/** Kilometres from a town to the nearest exact place of a story; one known only by its governorate has none. */
export function kmTo(story: Story, center: LngLat): number {
  if (story.reach !== 'town' && story.reach !== 'city') return Infinity;
  const points = story.road?.line ?? story.places.map((place) => place.at);
  return Math.min(...points.map((point) => kmBetween(center, point)));
}

export function nearestTown(at: LngLat, list: readonly MapTown[]): { town: MapTown; km: number } | null {
  let best: { town: MapTown; km: number } | null = null;
  for (const town of list) {
    const km = kmBetween(at, town.at);
    if (!best || km < best.km) best = { town, km };
  }
  return best;
}

export const aroundTown = (town: MapTown): Where => ({ kind: 'town', code: town.code, name: town.name, governorate: town.governorate, at: town.at });

/* ---------- outside Syria ---------- */

export interface Country {
  id: string;
  name: string;
  also: string[];
  at: LngLat;
  cities: string[];
}

export const COUNTRIES = rules.countries as unknown as Country[];
export const COUNTRY_BY_ID: Record<string, Country> = Object.fromEntries(COUNTRIES.map((country) => [country.id, country]));

/** The places abroad a story names. */
export const abroadPlaces = (story: Story): Place[] => (story.reach === 'abroad' ? story.places : story.abroad);

export const isAbroad = (story: Story) => story.audience === 'abroad' || story.reach === 'abroad' || story.abroad.length > 0;

/** The source named the country and no city. */
export const isWholeCountry = (place: Place) => place.country !== null && COUNTRY_BY_ID[place.country]?.name === place.name;

/** The countries with a page of their own in `/abroad`. */
const GUIDES: Record<string, string> = { tr: 'turkey', de: 'germany', nl: 'netherlands', lb: 'lebanon', fr: 'france', gb: 'united-kingdom', se: 'sweden' };

export interface PageLink {
  href: string;
  label: string;
}

export function guideTo(country: string | null): PageLink {
  const page = country ? GUIDES[country] : undefined;
  return page
    ? { href: `/abroad/${page}`, label: `دليل السوريين في ${COUNTRY_BY_ID[country!].name}` }
    : { href: '/abroad', label: 'دليل السوريين في الخارج' };
}

/** The guides that belong to a story about Syrians abroad: of its own countries, or the general one. */
export function guidesOf(story: Story): PageLink[] {
  if (!isAbroad(story)) return [];
  const countries = [...new Set(abroadPlaces(story).map((place) => place.country))].filter((id): id is string => !!id && id in GUIDES);
  return (countries.length ? countries : [null]).slice(0, 2).map(guideTo);
}

/* ---------- what a place is called ---------- */

export function placeName(where: Where): string {
  switch (where.kind) {
    case 'governorate': return GOVERNORATES_BY_ID[where.id].nameAr;
    case 'town': return where.name;
    case 'abroad': return where.country ? COUNTRY_BY_ID[where.country].name : 'الخارج';
    default: return 'سوريا';
  }
}

/** «في حلب», «ضمن 30 كم من الرستن», «للسوريين في ألمانيا» */
export function inPlace(where: Where): string {
  if (where.kind === 'town') return `ضمن ${AROUND_KM} كم من ${where.name}`;
  return `${where.kind === 'abroad' ? 'للسوريين في' : 'في'} ${placeName(where)}`;
}

/** The words before the place in the page's title. */
export function titleBefore(where: Where): string {
  if (where.kind === 'abroad') return 'السوريون في';
  return `ما الذي تغيّر ${where.kind === 'town' ? 'حول' : 'في'}`;
}

/* ---------- search ---------- */

export interface PlaceOption {
  key: string;
  name: string;
  detail: string | null;
  where: Where;
}

const governorateOption = (id: string, detail: string | null): PlaceOption => ({ key: `in-${id}`, name: GOVERNORATES_BY_ID[id].nameAr, detail, where: { kind: 'governorate', id } });

/** Before anyone types: the whole country, everywhere else, and the governorates. */
export const FIRST_OPTIONS: PlaceOption[] = [
  { key: 'syria', name: 'سوريا', detail: null, where: SYRIA },
  { key: 'abroad', name: 'خارج سوريا', detail: null, where: { kind: 'abroad', country: null } },
  ...[...GOVERNORATES].sort((a, b) => a.pickerOrder - b.pickerOrder).map((governorate) => governorateOption(governorate.id, null)),
];

const withoutThe = (text: string) => normalizeArabic(text).replace(/(^|\s)ال/g, '$1');

/** Governorates, then countries and their cities, then towns, by the start of any of their names. */
export function searchPlaces(query: string, list: readonly Town[], limit: number): PlaceOption[] {
  const typed = withoutThe(query);
  if (!typed) return FIRST_OPTIONS;
  const starts = (name: string) => withoutThe(name).startsWith(typed);
  const governorates = GOVERNORATES.filter((governorate) => starts(governorate.nameAr)).map((governorate) => governorateOption(governorate.id, 'محافظة'));
  const abroad = COUNTRIES.flatMap((country): PlaceOption[] => {
    const where: Where = { kind: 'abroad', country: country.id };
    if ([country.name, ...country.also].some(starts)) return [{ key: `out-${country.id}`, name: country.name, detail: 'خارج سوريا', where }];
    return country.cities.filter(starts).map((city) => ({ key: `out-${country.id}-${city}`, name: city, detail: country.name, where }));
  });
  const found = searchTowns(list, query, limit).map((town): PlaceOption => {
    const onMap = toMapTown(town);
    return { key: town.code, name: onMap.name, detail: town.place, where: aroundTown(onMap) };
  });
  return [...governorates, ...abroad, ...found].slice(0, limit);
}
