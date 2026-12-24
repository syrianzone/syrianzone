import page from '../../../data/atlas-my-town.json';
import { GOVERNORATES_BY_ID } from '@/Domain/geography/governorates';
import { normalizeArabic } from '@/Lib/arabic';
import { formatNumber } from '@/Lib/number';
import { periodAr } from './datasets';

/**
 * The towns of `/atlas/my-town`, built by `scripts/atlas/build-towns.mjs`:
 * IOM's survey, OCHA's Arabic names and the month a town's light came back.
 */
export const TOWNS_PAGE = page;

export interface Town {
  code: string;
  name: string;
  /** Where it is: «ناحية …، منطقة …، محافظة …», without repeating the town's own name. */
  place: string;
  districtId: string;
  districtName: string;
  governorateId: string;
  /** Position on the atlas's drawing. */
  x: number;
  y: number;
  /** People back from displacement inside Syria, and from abroad, since `TOWNS_PAGE.since`. */
  fromDisplacement: number;
  fromAbroad: number;
  population: number;
  /** Of those back, the ones who came in `TOWNS_PAGE.year`. */
  thisYear: number;
  /** People displaced from elsewhere who live here now. */
  displacedHere: number;
  /** Set when the town's light came back since then, after years of dark. */
  relit: { ym: string; monthsAfter: number; darkMonths: number } | null;
}

type Row = [string, string, number, number, number, number, number, number, number, number, number, number?, number?];
export interface TownsFile {
  subdistricts: string[];
  districts: string[][];
  towns: (string | number)[][];
}

export const returnedTo = (town: Town) => town.fromDisplacement + town.fromAbroad;

/** `2024-12` and 5 → `2025-05`. */
export function monthAfter(ym: string, months: number): string {
  const [year, month] = ym.split('-').map(Number);
  const index = year * 12 + month - 1 + months;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/** `2024-12` to `2025-05` → 5. */
export function monthsBetween(from: string, to: string): number {
  const count = (ym: string) => ym.split('-').map(Number).reduce((year, month) => year * 12 + month);
  return count(to) - count(from);
}

const governorateName = (id: string) => GOVERNORATES_BY_ID[id].nameAr;

function placeLine(name: string, subdistrict: string, district: string, governorate: string): string {
  const own = normalizeArabic(name);
  const parts: string[] = [];
  // «مركز …» is the sub-district around the district's own town: the district says it.
  if (!subdistrict.startsWith('مركز ') && ![own, normalizeArabic(district)].includes(normalizeArabic(subdistrict))) parts.push(`ناحية ${subdistrict}`);
  if (!district.startsWith('مركز ') && ![own, normalizeArabic(governorate)].includes(normalizeArabic(district))) parts.push(`منطقة ${district}`);
  parts.push(`محافظة ${governorate}`);
  return parts.join('، ');
}

export function readTowns(file: TownsFile): Town[] {
  return (file.towns as Row[]).map(([code, name, subdistrict, district, x, y, fromDisplacement, fromAbroad, population, thisYear, displacedHere, monthsAfter, darkMonths]) => {
    const [districtId, governorateId, districtName] = file.districts[district];
    return {
      code,
      name,
      place: placeLine(name, file.subdistricts[subdistrict], districtName, governorateName(governorateId)),
      districtId,
      districtName,
      governorateId,
      x: x / 10,
      y: y / 10,
      fromDisplacement,
      fromAbroad,
      population,
      thisYear,
      displacedHere,
      relit: monthsAfter === undefined || darkMonths === undefined ? null : { ym: monthAfter(page.since, monthsAfter), monthsAfter, darkMonths },
    };
  });
}

let pending: Promise<Town[]> | null = null;

/** The towns' chunk, fetched once and shared; a failed fetch can be tried again. */
export function loadTowns(): Promise<Town[]> {
  pending ??= import('../../../data/atlas-towns.json')
    .then((module) => readTowns(module.default as TownsFile))
    .catch((error: unknown) => {
      pending = null;
      throw error;
    });
  return pending;
}

/** Names people type that the UN's list writes otherwise. */
const OTHER_NAMES: Record<string, string[]> = {
  C1946: ['كوباني'],
  C2341: ['ضاحية حرستا', 'ضاحية الأسد'],
  C2439: ['قرى الأسد'],
  C2541: ['الحولة'],
  C2556: ['الحولة'],
  C3947: ['معرة مصرين'],
  C4446: ['الشدادي'],
  C4564: ['قامشلو'],
  C4881: ['ديريك'],
  C4988: ['سري كانيه'],
  C5167: ['أبو كمال'],
  C5929: ['الطبقة'],
  C6275: ['البعث'],
};

/** «كفرنبل» and «كفر نبل» are one name. */
const joined = (name: string) => normalizeArabic(name).replace(/\s/g, '');

/** Names that start with what was typed, then names with a word that does, then the rest; larger towns first. */
export function searchTowns(towns: readonly Town[], query: string, limit: number): Town[] {
  const word = normalizeArabic(query);
  const needle = joined(query);
  if (!needle) return [];
  const bare = needle.length > 4 ? needle.replace(/^ال/, '') : needle;
  const rankName = (written: string) => {
    const name = joined(written);
    if (name === needle || name === `ال${needle}`) return 0;
    if (name.startsWith(needle) || name.startsWith(`ال${needle}`)) return 1;
    const words = normalizeArabic(written);
    if (words.includes(` ${word}`) || words.includes(` ال${word}`)) return 2;
    return name.includes(bare) ? 3 : 4;
  };
  const rank = (town: Town) => Math.min(...[town.name, ...(OTHER_NAMES[town.code] ?? [])].map(rankName));
  return towns
    .map((town) => ({ town, rank: rank(town) }))
    .filter((entry) => entry.rank < 4)
    .sort((a, b) => a.rank - b.rank || b.town.population - a.town.population)
    .slice(0, limit)
    .map((entry) => entry.town);
}

/** What the page offers before anyone types: the largest town whose light came back, in each governorate. */
export function suggestedTowns(towns: readonly Town[], limit: number): Town[] {
  const largest = new Map<string, Town>();
  for (const town of towns) {
    if (town.relit && town.population > (largest.get(town.governorateId)?.population ?? 0)) largest.set(town.governorateId, town);
  }
  return [...largest.values()].sort((a, b) => b.population - a.population).slice(0, limit);
}

const apart = (a: Town, b: Town) => Math.hypot(a.x - b.x, a.y - b.y);

/** The closest towns where people live, with their distance in kilometres. */
export function nearbyTowns(towns: readonly Town[], town: Town, limit: number): { town: Town; km: number }[] {
  return towns
    .filter((other) => other.code !== town.code && other.population > 0)
    .sort((a, b) => apart(a, town) - apart(b, town))
    .slice(0, limit)
    .map((other) => ({ town: other, km: apart(other, town) * page.km_per_unit }));
}

/** A count of people, with the smallest ones left vague: a village of six is not a statistic. */
export function peopleText(count: number): string {
  return count > 0 && count < 10 ? 'أقل من 10' : formatNumber(count);
}

/** «44,061 شخصاً», «أقل من 10 أشخاص». */
function peopleCounted(count: number): string {
  if (count < 10) return `${peopleText(count)} أشخاص`;
  const rest = count % 100;
  if (rest > 10) return `${peopleText(count)} شخصاً`;
  return `${peopleText(count)} ${rest > 2 ? 'أشخاص' : 'شخص'}`;
}

function yearsAr(years: number): string {
  if (years === 2) return 'سنتين';
  return years < 11 ? `${years} سنوات` : `${years} سنة`;
}

/** Light below this can't be told from the sensor's own noise (as on `/atlas/nights`). */
const FAINT = 0.5;

/**
 * What the light says about a town, in one line. `before` and `now` are its
 * radiance in October of 2012 and 2026, null where the satellite has no
 * reading. `good` marks the lines worth celebrating.
 */
export function lightLine(town: Town, before: number | null, now: number | null): { text: string; good: boolean } | null {
  if (town.relit) return { text: `عاد الضوء في ${periodAr(town.relit.ym)} بعد ${yearsAr(Math.floor(town.relit.darkMonths / 12))} من العتمة`, good: true };
  if (before === null || now === null) return null;
  if (before < FAINT && now < FAINT) return { text: 'الضوء هنا أخفت من أن تُقارن سنواته', good: false };
  const share = now / before;
  if (share > 1.1) return { text: 'الضوء اليوم أقوى مما كان في 2012', good: true };
  if (share >= 0.9) return { text: 'الضوء اليوم كما كان في 2012 تقريباً', good: true };
  if (share < 0.05) return { text: 'الضوء اليوم أقل من 5% مما كان في 2012', good: false };
  return { text: `الضوء اليوم نحو ${Math.round(share * 20) * 5}% مما كان في 2012`, good: false };
}

/** A post about a town: its news, then the page's address, which X and the chat apps turn into the town's own card. */
export function townPost(town: Town, light: string | null): string {
  const back = returnedTo(town);
  return [
    `${town.name} اليوم`,
    ...(back ? [`عاد إليها ${peopleCounted(back)} منذ ${periodAr(page.since)}.`] : []),
    ...(light ? [`${light}.`] : []),
    '',
    'ابحث عن بلدتك:',
    `https://syrian.zone/atlas/my-town?t=${town.code}`,
  ].join('\n');
}
