import { afterEach, describe, expect, it, vi } from 'vitest';
import { archiveFacets, fetchHouseData } from './data';
import { PROVINCES, type Mode } from './types';

const stubSheet = (csv: string) => vi.stubGlobal('fetch', vi.fn(async () => new Response(csv)));

afterEach(() => vi.unstubAllGlobals());

describe('fetchHouseData', () => {
    it('counts the winners sheet\'s «مؤنث» as women', async () => {
        stubSheet('Name,BirthYear,Sex\nمريم,1980,مؤنث\nهدى,1981,أنثى\nسامر,1982,ذكر\n');

        const { rows } = await fetchHouseData('winners');

        expect(rows.map((row) => row.__sexNorm)).toEqual(['أنثى', 'أنثى', 'ذكر']);
    });

    it('leaves an unknown age empty instead of zero and under 30', async () => {
        stubSheet('Name,BirthYear,Sex\nأحمد,,ذكر\n');

        const { rows } = await fetchHouseData('candidates');

        expect(rows[0].Age).toBe('');
        expect(rows[0].__ageGroup).toBe('');
    });
});

it('filters each archive tab only by what its own sheet has', () => {
    const keys = (mode: Mode) => archiveFacets(mode).map((facet) => facet.key);

    // A filter kept from another tab would match no row and show a false zero.
    expect(keys('voters')).toEqual(['sex', 'age', 'appeal']);
    expect(keys('candidates')).toEqual(['sex', 'age', 'result']);
    expect(keys('winners')).toEqual(['sex', 'age', 'district']);
    expect(keys('presidential')).toEqual(['sex', 'age']);
});

it('names every archive governorate in Arabic', () => {
    expect(PROVINCES.map((province) => province.label).filter((label) => /[a-z]/i.test(label))).toEqual([]);
});
