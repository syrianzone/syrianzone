import map from '../../../data/atlas-map.json';
import story from '../../../data/liberation.json';
import named from '../../../data/liberation-places.json';
import { SYRIAN_MONTHS_AR } from '@/Lib/syrian-date';
import { realTime, STORY_END, storyTime } from './clock';
import type { Fate } from './hours';

/** The story of `/liberation`, told by the clock in `./clock` (docs/modules/liberation.md). */
const { minLon, maxLat, kx, scale } = map.projection;
const point = (lon: number, lat: number): [number, number] => [(lon - minLon) * kx * scale, (maxLat - lat) * scale];

export type BeatKind = 'field' | 'people' | 'politics';

export const LAND_OUTLINE = map.outline;
export const CHAPTERS = story.chapters.map((chapter) => ({ ...chapter, t: storyTime(chapter.from) }));
export interface Beat {
    t: number;
    at: string;
    /** What the written story says instead of the day, when a day would claim too much. */
    when?: string;
    kind: BeatKind;
    text: string;
    source: string;
}
export const BEATS: Beat[] = story.beats.map((beat) => ({ ...beat, kind: beat.kind as BeatKind, t: storyTime(beat.at) }));
export const CAMERA = story.camera.map(({ at, lon, lat, ...rest }) => ({ ...rest, t: storyTime(at), x: point(lon, lat)[0], y: point(lon, lat)[1] }));
export const WAYS = story.ways.map(({ from, to, points, wide }) => ({ from: storyTime(from), to: storyTime(to), wide, points: points.map(([lon, lat]) => point(lon, lat)) }));
export const LANDMARKS = story.landmarks.map(({ id, at, lon, lat, size }) => ({ id, size, t: storyTime(at), x: point(lon, lat)[0], y: point(lon, lat)[1] }));
export interface Figure {
    value: string;
    unit: string;
    label: string;
    detail: string;
    source: string;
    /** The section of this site that names them. It is offered only while the site lists that section. */
    names?: string;
}
export const FIGURES: Figure[] = story.figures;
export const SOURCES = story.sources;
export const sourceOf = (id: string) => SOURCES.find((source) => source.id === id) as (typeof SOURCES)[number];

export interface NamedPlace {
    name: string;
    x: number;
    y: number;
    t: number;
    /** 0 a city, 1 a town, 2 a village. */
    rank: number;
}
export const PLACES: NamedPlace[] = (named.places as [string, number, number, number, number][]).map(([name, x, y, t, rank]) => ({ name, x, y, t, rank }));

/** The last item that has begun at `t`, or the first. */
export function currentIndex(items: readonly { t: number }[], t: number): number {
    let found = 0;
    for (let i = 1; i < items.length && items[i].t <= t; i++) found = i;
    return found;
}

const local = (t: number) => new Date(realTime(t).getTime() + 3 * 3_600_000);
export const dateAr = (t: number): string => {
    const day = local(t);
    return `${day.getUTCDate()} ${SYRIAN_MONTHS_AR[day.getUTCMonth()]} ${day.getUTCFullYear()}`;
};
const monthAr = (t: number): string => dateAr(t).split(' ').slice(1).join(' ');

/** What the clock over the map says: the day of the battle and its hour, or only the date before and after it. */
export function momentAr(t: number): { day: number | null; date: string; hour: string | null } {
    if (t < -24) return { day: null, date: monthAr(t), hour: null };
    if (t > 360) return { day: null, date: t < 420 || t > 566 ? monthAr(t) : dateAr(t), hour: null };
    const day = Math.floor(t / 24) + 1;
    return { day: day >= 1 && day <= 12 ? day : null, date: dateAr(t), hour: `${String(local(t).getUTCHours()).padStart(2, '0')}:00` };
}

/** The days a chapter covers. */
export function chapterDatesAr(index: number): string {
    const [from, to] = [CHAPTERS[index].t, CHAPTERS[index + 1]?.t ?? STORY_END];
    const say = from < -24 || to > 566 || index === 7 ? monthAr : dateAr;
    const [first, last] = [say(from), say(to - 1)];
    if (first === last) return first;
    const [a, b] = [first.split(' '), last.split(' ')];
    // «27 – 28 تشرين الثاني 2024»: what both days share is said once.
    while (a.length > 1 && a[a.length - 1] === b[b.length - 1]) {
        a.pop();
        b.pop();
    }
    return `${a.join(' ')} – ${last}`;
}

/** The part of the day an hour belongs to, as people say it. */
function partOfDay(hour: number): string {
    if (hour < 4) return 'بعد منتصف ليل';
    if (hour < 7) return 'فجر';
    if (hour < 12) return 'صباح';
    if (hour < 16) return 'ظهر';
    if (hour < 20) return 'مساء';
    return 'ليل';
}

/** The answer to «when was my town freed?». The hour is read from the map, so it is always «about». */
export function fateAr(fate: Fate): { title: string; detail: string } {
    if (fate.kind === 'occupied') return { title: 'ما زالت تحت الاحتلال', detail: 'الجولان السوري محتل منذ 1967.' };
    if (fate.kind === 'before') return { title: 'كانت محررة قبل المعركة', detail: 'خارج سيطرة النظام عشية 27 تشرين الثاني 2024.' };
    if (fate.kind === 'joined') {
        return fate.accord
            ? { title: monthAr(fate.at), detail: 'انضمت إلى الدولة بالاتفاق بين الحكومة و«قسد».' }
            : { title: dateAr(fate.at), detail: 'دخلتها الدولة بعد انسحاب «قسد».' };
    }
    const date = dateAr(fate.at).replace(/ \d{4}$/, '');
    const day = Math.floor(fate.at / 24) + 1;
    return { title: `${partOfDay(local(fate.at).getUTCHours())} ${date}`, detail: day <= 12 ? `اليوم ${day} من المعركة، تقريباً.` : 'بعد سقوط النظام بأيام، تقريباً.' };
}
