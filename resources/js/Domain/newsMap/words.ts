import type { Side, Story, TotalKind, Way } from './types';
import rules from '../../../data/news-map.json';
import { GOVERNORATES_BY_ID } from '@/Domain/geography/governorates';
import { formatNumber } from '@/Lib/number';
import { COUNTRY_BY_ID, abroadPlaces, inPlace, isWholeCountry, kmBetween, type Where } from './places';
import { channelOf } from './story';

/** `[3 to 10, 11 to 99, the rest]` */
type Forms = [string, string, string];

const UNITS: Record<string, Forms> = {
  people: ['أشخاص', 'شخصاً', 'شخص'],
  family: ['عائلات', 'عائلة', 'عائلة'],
  home: ['منازل', 'منزلاً', 'منزل'],
  school: ['مدارس', 'مدرسة', 'مدرسة'],
  lamp: ['مصابيح', 'مصباحاً', 'مصباح'],
  pupil: ['طلاب', 'طالباً', 'طالب'],
  tree: ['غرسات', 'غرسة', 'غرسة'],
  sub: ['مشتركين', 'مشتركاً', 'مشترك'],
};

const NEWS: Forms = ['أخبار', 'خبراً', 'خبر'];

function form(count: number, [few, many, rest]: Forms): string {
  const last = count % 100;
  if (last > 2 && last < 11) return few;
  return last > 10 ? many : rest;
}

export const isCountable = (unit: string) => unit in UNITS;
export const countOf = (count: number, unit: string) => `${formatNumber(count)} ${form(count, UNITS[unit])}`;

/** «خبران», «7 أخبار», «12 خبراً» */
export function newsCount(count: number): string {
  if (count === 0) return 'لا أخبار';
  if (count === 1) return 'خبر واحد';
  return count === 2 ? 'خبران' : `${formatNumber(count)} ${form(count, NEWS)}`;
}

export function newNewsCount(count: number): string {
  if (count === 1) return 'خبر جديد';
  return count === 2 ? 'خبران جديدان' : `${formatNumber(count)} ${form(count, ['أخبار جديدة', 'خبراً جديداً', 'خبر جديد'])}`;
}

/** «7 تغيّرات معلنة في سوريا» */
export function changesTitle(count: number, where: Where): string {
  const said = count === 1
    ? 'تغيّر معلن واحد'
    : count === 2 ? 'تغيّران معلنان' : `${formatNumber(count)} ${form(count, ['تغيّرات معلنة', 'تغيّراً معلناً', 'تغيّر معلن'])}`;
  return `${said} ${inPlace(where)}`;
}

/** Rounded down, never up: 45 thousand, 1.2 million. */
export function roundedDown(count: number): string {
  if (count >= 1e6) return `${formatNumber(Math.floor(count / 1e5) / 10)} مليون`;
  return count >= 1e4 ? `${formatNumber(Math.floor(count / 1e3))} ألف` : formatNumber(count);
}

export function totalText(what: TotalKind, count: number): string {
  if (what === 'water') return 'نسمة شملتهم عودة المياه';
  const unit = count < 1e4 ? form(count, UNITS[what === 'home' ? 'family' : 'school']) : UNITS[what === 'home' ? 'family' : 'school'][2];
  return what === 'home' ? `${unit} عادت إلى ديارها` : `${unit} فتحت أبوابها`;
}

const governorateName = (id: string) => GOVERNORATES_BY_ID[id].nameAr;

/** «دير حافر، حلب», «طرابلس، ليبيا», «كل سوريا» */
export function placeText(story: Story, where: Where): string {
  if (story.reach === 'abroad' || (story.audience === 'abroad' && story.places.length === 0)) {
    const places = abroadPlaces(story);
    if (places.length === 0) return 'خارج سوريا';
    if (places.length === 1) return isWholeCountry(places[0]) ? places[0].name : `${places[0].name}، ${COUNTRY_BY_ID[places[0].country!].name}`;
    return `${places.slice(0, 2).map((place) => place.name).join('، ')}${places.length > 2 ? ` و${places.length - 2} غيرهما` : ''}`;
  }
  if (story.places.length === 0 || story.places.length > 8) return 'كل سوريا';
  const near = where.kind === 'town' && !story.road
    ? [...story.places].sort((a, b) => kmBetween(where.at, a.at) - kmBetween(where.at, b.at))[0]
    : story.places[0];
  const name = story.road ? story.road.ends.join(' – ') : near.name;
  const governorate = near.governorate ? governorateName(near.governorate) : '';
  return `${name}${story.reach === 'town' && name !== governorate ? `، ${governorate}` : ''}${story.abroad.length ? ` – ${story.abroad[0].name}` : ''}`;
}

/** «في الرستن», «12 كم», or nothing for news without an exact place. */
export function distanceText(km: number, town: string): string {
  if (km > 1000) return '';
  return km < 1.5 ? `في ${town}` : `${Math.round(km)} كم`;
}

const names = (story: Story) => story.places.map((place) => place.name).join('، ');

/** How exactly the source named the place, and what in the drawing is only an illustration. */
export function exactness(story: Story): string {
  if (story.reach === 'governorate') {
    return story.places.length > 8 ? 'الخبر يشمل سوريا كلها' : `المصدر ذكر ${story.places.length > 1 ? 'المحافظات' : 'المحافظة'} فقط: ${names(story)}`;
  }
  if (story.reach === 'country') return story.audience === 'abroad' ? 'خبر لكل السوريين في الخارج، بلا مكان على الخريطة' : 'خبر لكل سوريا، بلا مكان على الخريطة';
  if (story.reach === 'abroad') {
    if (isWholeCountry(story.places[0])) return `المصدر ذكر البلد فقط: ${names(story)}`;
    return `المصدر ذكر المدينة: ${names(story)}. ${story.thing === 'gate' ? 'الخط توضيحي، وليس مسار الطائرة' : 'المبنى رمز، وليس موقع السفارة'}`;
  }
  if (story.detour) return 'المحافظة أعلنت الإغلاق فقط. الطرق البديلة محسوبة من الخريطة، وليست تحويلة رسمية';
  if (story.road) return `المصدر ذكر طرفي الطريق. الخط أقصر طريق بينهما على الخريطة${story.number?.unit === 'km' ? `، والعمل على ${story.number.value} كم منه` : ''}`;
  const drawn = story.thing === 'trees' ? 'الأشجار المرسومة' : story.thing === 'farm' ? 'الحقول المرسومة' : `الشوارع والبيوت ${story.state === 'stopped' ? 'الملوّنة' : 'المضاءة'}`;
  return `المصدر ذكر ${story.reach === 'city' ? 'المدينة' : 'المكان'}: ${names(story)}. ${drawn} توضيحية`;
}

const CHANNELS: Record<string, string> = rules.channels;
const SANA = CHANNELS.sana_gov;

/** Who announced it: «سانا», «محافظة حمص», «الإخبارية السورية». A post without a channel stands on SANA's own website. */
export function sourceName(link: string): string {
  const channel = channelOf(link);
  return channel ? CHANNELS[channel] ?? channel : SANA;
}

export function sourceLinkText(link: string): string {
  const source = sourceName(link);
  if (source === SANA) return channelOf(link) ? 'الخبر في قناة سانا' : 'الخبر على سانا';
  return channelOf(link) === 'AlekhbariahSY' ? `الخبر في قناة ${source}` : `إعلان ${source}`;
}

/** One post of each source, the last to speak first. */
export function onePerSource(links: readonly string[]): string[] {
  const posts = new Map(links.map((link) => [sourceName(link), link]));
  return [...posts.values()].reverse();
}

const SIDES: Record<Side, string> = { N: 'الشمال', S: 'الجنوب', E: 'الشرق', W: 'الغرب' };
const kilometres = (meters: number) => (meters / 1000).toFixed(1);

export const wayText = (way: Way) => `من ${SIDES[way.from]} إلى ${SIDES[way.to]}: ${kilometres(way.meters_now)} كم بدل ${kilometres(way.meters_before)}`;
