import { describe, expect, it } from 'vitest';
import { birthYearOf, generationsLayout, standingOf, standingParts, WIDE_FRAME } from './generations';
import { buildRoster, isSitting, type HouseMember } from './roster';

const [row] = buildRoster(undefined);
const born = (...years: string[]): HouseMember[] => years.map((birth_year, i) => ({ ...row, member_number: String(i), birth_year }));
const words = (members: readonly HouseMember[], year: number): string => standingParts(standingOf(members, year)).join(' ');

describe('a birth year', () => {
    it('is not guessed when the table has none that can be true', () => {
        expect(born('1986', '', 'غير معروف', '19', '19860').map(birthYearOf)).toEqual([1986, null, null, null, null]);
    });
});

describe('the reader among the members', () => {
    const members = born('1950', '1960', '1970', '1970', '1980');

    it('is told how many are older and how many younger', () => {
        expect(words(members, 1965)).toBe('أصغر من عضوين وأكبر من 3 أعضاء');
        expect(words(members, 1975)).toBe('أصغر من 4 أعضاء وأكبر من عضو واحد');
    });

    it('is not counted among the older or the younger of the same year', () => {
        expect(standingOf(members, 1970)).toMatchObject({ older: 2, younger: 1 });
        expect(words(members, 1950)).toBe('أكبر من 4 أعضاء');
        expect(words(members, 1980)).toBe('أصغر من 4 أعضاء');
    });

    it('is older or younger than all only when every year is known', () => {
        expect(words(members, 1940)).toBe('أكبر من كل الأعضاء');
        expect(words(members, 2000)).toBe('أصغر من كل الأعضاء');
        expect(words([...members, ...born('')], 2000)).toBe('أصغر من 5 أعضاء');
    });
});

describe('the generations', () => {
    const frame = { ...WIDE_FRAME, width: 640, height: 560 };

    it('put the members of 2026 into their decades', () => {
        const { generations } = generationsLayout(buildRoster(undefined).filter(isSitting), frame, null);
        expect(generations.map(({ label, count }) => `${label} ${count}`)).toEqual(['الخمسينيات 9', 'الستينيات 41', 'السبعينيات 74', 'الثمانينيات 72', 'التسعينيات 10']);
    });

    it('seat the reader without counting them, and a member without a year at the end', () => {
        const layout = generationsLayout(born('1971', '', '1989'), frame, 1975);
        expect(layout.generations.map(({ label, count }) => `${label} ${count}`)).toEqual(['السبعينيات 1', 'الثمانينيات 1', 'غير محدد 1']);
        expect(layout.you).not.toBeNull();
        expect(generationsLayout(born('1971'), frame, null).you).toBeNull();
    });
});
