import { formatArabicCount } from '@/Lib/arabicCount';
import { memberKey, type HouseMember } from './roster';
import { COLUMN, HALF_WIDTH, RADIUS, ROW, type Layout, type Spot } from './tiles';

export interface Generation {
    /** «السبعينيات» */
    label: string;
    /** Its members, without the reader. */
    count: number;
    /** The middle of its first line of seats. */
    y: number;
}

export interface GenerationsLayout extends Layout {
    generations: Generation[];
    /** The reader's own seat, once they gave a year. */
    you: Spot | null;
}

interface Frame {
    width: number;
    height: number;
    /** The room for the generations' names, on the right. */
    names: number;
}

/** A frame as wide as the map, and a narrow one that keeps faces large on a phone. */
export const WIDE_FRAME = { names: 124 };
export const NARROW_FRAME: Frame = { width: 424, height: 604, names: 124 };

const YOU = 'you';
const UNKNOWN = Infinity;
const DECADES: Record<number, string> = {
    1930: 'الثلاثينيات', 1940: 'الأربعينيات', 1950: 'الخمسينيات', 1960: 'الستينيات',
    1970: 'السبعينيات', 1980: 'الثمانينيات', 1990: 'التسعينيات', 2000: 'الألفينات',
};

/** The year a member was born, or null when the table has none that can be true. */
export function birthYearOf(member: HouseMember): number | null {
    const year = parseInt(member.birth_year, 10);
    return year >= 1900 && year <= 2100 ? year : null;
}

const decadeOf = (year: number): number => (year === UNKNOWN ? UNKNOWN : Math.floor(year / 10) * 10);
const labelOf = (decade: number): string => (decade === UNKNOWN ? 'غير محدد' : DECADES[decade] ?? `${decade}\u2013${decade + 9}`);

/** Between two generations. */
const GAP = 12;
const LARGEST = 1.3;
const SMALLEST = 0.5;

/** The members in lines by the decade they were born in, the oldest at the top right, and the reader among them. */
export function generationsLayout(members: readonly HouseMember[], { width, height, names }: Frame, year: number | null): GenerationsLayout {
    const people = members.map((member) => ({ key: memberKey(member), year: birthYearOf(member) ?? UNKNOWN }));
    // The reader sits after the members of the same year.
    const all = [...people, ...(year === null ? [] : [{ key: YOU, year }])].sort((a, b) => a.year - b.year);
    const lines = [...new Set(all.map((person) => decadeOf(person.year)))].map((decade) => ({ decade, list: all.filter((person) => decadeOf(person.year) === decade) }));

    // Every second row starts half a seat further in.
    const perRow = (scale: number): number => Math.max(1, Math.floor((width - names) / (COLUMN * scale) - 0.5));
    const rowsOf = (count: number, scale: number): number => Math.ceil(count / perRow(scale));
    const heightAt = (scale: number): number => {
        const rows = lines.reduce((sum, { list }) => sum + rowsOf(list.length, scale), 0);
        return (rows * ROW + 2 * RADIUS - ROW) * scale + (lines.length - 1) * GAP;
    };
    let scale = LARGEST;
    while (scale > SMALLEST && heightAt(scale) > height) scale -= 0.01;

    const start = (height - heightAt(scale)) / 2 + RADIUS * scale;
    const tops = lines.map((_, i) => start + lines.slice(0, i).reduce((sum, { list }) => sum + rowsOf(list.length, scale) * ROW * scale + GAP, 0));
    const seat = (i: number, top: number): Spot => {
        const row = Math.floor(i / perRow(scale));
        return {
            x: width - names - HALF_WIDTH * scale - ((i % perRow(scale)) + (row % 2) / 2) * COLUMN * scale,
            y: top + row * ROW * scale,
            scale,
        };
    };
    const spots = new Map(lines.flatMap(({ list }, line) => list.map(({ key }, i): [string, Spot] => [key, seat(i, tops[line])])));
    return {
        spots,
        width,
        height,
        generations: lines.map(({ decade, list }, i) => ({ label: labelOf(decade), count: list.filter(({ key }) => key !== YOU).length, y: tops[i] })),
        you: spots.get(YOU) ?? null,
    };
}

export interface Standing {
    /** Members born before the reader, after, and in the same year. */
    older: number;
    younger: number;
    same: HouseMember[];
    /** Whether every member's year is known, so that «all» can be said. */
    complete: boolean;
}

/** Where someone born in `year` would stand among the members. */
export function standingOf(members: readonly HouseMember[], year: number): Standing {
    const years = members.map(birthYearOf);
    return {
        older: years.filter((born) => born !== null && born < year).length,
        younger: years.filter((born) => born !== null && born > year).length,
        same: members.filter((_, i) => years[i] === year),
        complete: !years.includes(null),
    };
}

/** «من» asks for «عضوين», not «عضوان». */
const than = (count: number): string => formatArabicCount(count, { one: 'عضو واحد', two: 'عضوين', few: 'أعضاء', many: 'عضواً', hundred: 'عضو' });

/** «أصغر من 132 عضواً» and «وأكبر من 71 عضواً», apart so that a narrow line breaks between them. */
export function standingParts({ older, younger, same, complete }: Standing): string[] {
    if (complete && !same.length && !younger) return ['أصغر من كل الأعضاء'];
    if (complete && !same.length && !older) return ['أكبر من كل الأعضاء'];
    return [
        ...(older ? [`أصغر من ${than(older)}`] : []),
        ...(younger ? [`${older ? 'و' : ''}أكبر من ${than(younger)}`] : []),
    ];
}
