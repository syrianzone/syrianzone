import { GOVERNORATES_BY_ID } from '@/Domain/geography/governorates';
import { toWesternDigits } from '@/Lib/arabic';
import { formatArabicCount } from '@/Lib/arabicCount';
import raw from '../../../data/martyrs.json';

export interface MartyrSource {
    name: string;
    url: string;
}

export interface Martyr {
    slug: string;
    name: string;
    alias: string | null;
    role: string;
    /** Where the person was from or was active; an id of `governorates.json`. */
    governorate: string;
    place: string | null;
    year: number;
    date: string | null;
    bio: string;
    /** Changes the wording to «الشهيدة». */
    female?: boolean;
    /** A family lost together, with one card and one wide photo. */
    family?: boolean;
    /** What the card's title and year leave open, in small print on the card. */
    note?: string;
    /** File name in `public/images/martyrs`, without the extension. */
    portrait: string | null;
    sources: MartyrSource[];
}

/** A person a visitor added, after an editor accepted the suggestion. */
export interface AddedMartyr {
    slug: string;
    name: string;
    role: string | null;
    governorate: string | null;
    died_on: string | null;
    bio: string | null;
    source_url: string | null;
}

const data = raw as unknown as {
    leaders: Martyr[];
    register: Martyr[];
    deterrence: { announced: number; names: string[] };
};

/** The military exhibition's corner, by year: the hall walks from 2011 to 2024. */
export const LEADERS = data.leaders;

/** «وجوه في ذاكرة الثورة»: people outside the military corner, by year. */
export const REGISTER = data.register;

/** The fallen of «ردع العدوان». Equal names are different people, so none is removed. */
export const DETERRENCE_NAMES = data.deterrence.names;

/** The number the defence ministry announced; the list has two names fewer. */
export const DETERRENCE_ANNOUNCED = data.deterrence.announced;

export function martyrTitle({ female, family }: Pick<Martyr, 'female' | 'family'>) {
    if (family) return 'شهداء بإذن الله';
    return female ? 'الشهيدة بإذن الله' : 'الشهيد بإذن الله';
}

export const portraitUrl = (portrait: string) => `/images/martyrs/${portrait}.webp`;

export const governorateLabel = (id: string | null) => (id ? (GOVERNORATES_BY_ID[id]?.nameAr ?? null) : null);

export const martyrCountLabel = (count: number) =>
    formatArabicCount(count, { one: 'شهيد واحد', two: 'شهيدان', few: 'شهداء', many: 'شهيداً', hundred: 'شهيد' });

/** One shape for the grid of faces, whether curated or added by a visitor. */
export interface RegisterEntry {
    slug: string;
    name: string;
    alias: string | null;
    title: string;
    role: string | null;
    governorate: string | null;
    year: number | null;
    date: string | null;
    place: string | null;
    bio: string | null;
    family?: boolean;
    note?: string;
    portrait: string | null;
    sources: MartyrSource[];
}

const yearIn = (text: string | null) => Number(toWesternDigits(text ?? '').match(/\b20[1-2]\d\b/)?.[0]) || null;

export function registerEntries(added: readonly AddedMartyr[]): RegisterEntry[] {
    return [
        ...REGISTER.map((martyr) => ({ ...martyr, title: martyrTitle(martyr) })),
        ...added.map((martyr) => ({
            slug: martyr.slug,
            name: martyr.name,
            alias: null,
            // A visitor does not state a gender, so the title leaves it out.
            title: 'من شهداء الثورة بإذن الله',
            role: martyr.role,
            governorate: martyr.governorate,
            year: yearIn(martyr.died_on),
            date: martyr.died_on,
            place: null,
            bio: martyr.bio,
            portrait: null,
            sources: martyr.source_url ? [{ name: 'المصدر', url: martyr.source_url }] : [],
        })),
    ] as RegisterEntry[];
}

/** A letter that joins the next one, and a letter after it. */
const LAST_JOIN = /[بتثجحخسشصضطظعغفقكلمنهيئ](?=[\u0621-\u064a])(?!.*[بتثجحخسشصضطظعغفقكلمنهيئ][\u0621-\u064a])/;
const JOIN_BEFORE_ALEF = /[بتثجحخسشصضطظعغفقكلمنهيئ](?=ا)/;

/** Draws out the first word of a line, as on the blocks in Damascus: «قائد لواء» becomes «قـــــائد لواء». */
export function drawnOut(line: string) {
    const [word, ...rest] = line.split(' ');
    const join = JOIN_BEFORE_ALEF.test(word) ? JOIN_BEFORE_ALEF : LAST_JOIN;
    return [word.replace(join, '$&ـــــ'), ...rest].join(' ');
}
