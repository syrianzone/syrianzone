import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import mapData from '../../resources/data/atlas-map.json';
import detail from '../../resources/data/atlas-nights-detail.json';
// @ts-expect-error plain ES module, shared with `node scripts/atlas/build-towns.mjs`
import { buildTowns, PATHS, placeName, relight, serialise } from './build-towns.mjs';
// @ts-expect-error plain ES module, shared with the build scripts
import { parseCsv } from './lib/text.mjs';

/** The figures of /atlas/my-town are generated: the committed files must match the committed sources. */
type Town = [code: string, name: string, subdistrict: number, district: number, x: number, y: number, displaced: number, abroad: number, total: number, thisYear: number, displacedHere: number, month?: number, dark?: number];
type Built = {
    page: { returned: number; year: number; km_per_unit: number; relit: number; reference_period: string; lights: { asset: string; grid: { west: number; north: number; cell_lon: number; cell_lat: number }; nights: { ym: string; mean: number }[] } };
    packed: Uint8Array;
    top: { units: Record<string, [string, string, number][]> };
    towns: { subdistricts: string[]; districts: [string, string, string][]; towns: Town[] };
};

let built: Built;
let towns: Map<string, Town>;
beforeAll(() => {
    built = buildTowns();
    towns = new Map(built.towns.towns.map((town) => [town[0], town]));
});

describe('the towns data', () => {
    it('is fresh: rebuilding from the sources gives the committed files', () => {
        expect(readFileSync(PATHS.page, 'utf8')).toBe(serialise(built.page));
        expect(readFileSync(PATHS.towns, 'utf8')).toBe(serialise(built.towns));
        expect(readFileSync(PATHS.top, 'utf8')).toBe(serialise(built.top));
        expect(Buffer.compare(readFileSync(`public${built.page.lights.asset}`), built.packed)).toBe(0);
    });

    it('counts every surveyed person once, with a city’s neighbourhoods added up', () => {
        const survey = JSON.parse(readFileSync('storage/app/seed_data/atlas/dtm/round-20/provenance.json', 'utf8')) as { totals: Record<string, number>; year_to_date: number };
        const sum = (column: 6 | 7 | 8 | 9 | 10) => built.towns.towns.reduce((total, town) => total + town[column], 0);
        expect([sum(6), sum(7), sum(8)]).toEqual([survey.totals.idp_returnees, survey.totals.arrivals_origin, survey.totals.total_population]);
        expect([sum(9), sum(10)]).toEqual([survey.totals.idp_returnees_year + survey.totals.arrivals_origin_year, survey.totals.idps]);
        expect(built.page.year).toBe(survey.year_to_date);
        expect(built.page.returned).toBe(survey.totals.idp_returnees + survey.totals.arrivals_origin);
        expect(towns.size).toBe(built.towns.towns.length);
        expect(towns.get('C1007')?.slice(6, 9)).toEqual([149672, 123674, 2131771]);
        expect(towns.get('C1007')?.[1]).toBe('حلب');
    });

    it('never has more people back or displaced than people living there, nor more this year than in all', () => {
        for (const town of built.towns.towns) {
            expect(town[6] + town[7] + town[10], town[0]).toBeLessThanOrEqual(town[8]);
            expect(town[9], town[0]).toBeLessThanOrEqual(town[6] + town[7]);
        }
    });

    it('lists the most returned-to towns of a governorate and of a district, largest first', () => {
        expect(built.top.units['gov:idlib'].slice(0, 2)).toEqual([['C3985', 'معرة النعمان', 44061], ['C3871', 'إدلب', 34125]]);
        expect(built.top.units['gov:damascus'].map(([code]) => code)).toEqual(['C1001', 'C1002']);
        expect(built.top.units['dist:damascus']).toEqual(built.top.units['gov:damascus']);
        const governorates = Object.keys(built.top.units).filter((unit) => unit.startsWith('gov:'));
        expect(governorates).toHaveLength(14);
        for (const rows of Object.values(built.top.units)) {
            const counts = rows.map(([, , count]) => count);
            expect(counts.length).toBeLessThanOrEqual(5);
            expect(counts).toEqual([...counts].sort((a, b) => b - a));
        }
    });

    it('does not say the light is back where it only flickers: Beit Yashout has a tenth of its 2012 light', () => {
        expect(built.towns.towns.find(([, name]) => name.startsWith('بيت ياشوط'))).toHaveLength(11);
        expect(built.page.relit).toBe(466);
    });

    it('puts every town in a sub-district, a district and the drawing', () => {
        for (const [code, name, subdistrict, district, x, y] of built.towns.towns) {
            expect(name.trim() === name && name !== '', code).toBe(true);
            expect(built.towns.subdistricts[subdistrict], code).toBeTruthy();
            expect(built.towns.districts[district], code).toBeTruthy();
            expect(x > 0 && x < 10000 && y > 0 && y < 8310, `${code} ${x},${y}`).toBe(true);
        }
    });

    it('draws every town inside the 4 km cell of light it stands in: the page reads its light from its place on the drawing', () => {
        const { west, north, cell_lon, cell_lat } = built.page.lights.grid;
        const { minLon, maxLat, kx, scale } = mapData.projection;
        const cell = (lon: number, lat: number) => `${Math.floor((lon - west) / cell_lon)},${Math.floor((north - lat) / cell_lat)}`;
        const places = parseCsv(readFileSync('storage/app/seed_data/atlas/place-names/names.csv', 'utf8')) as { pcode: string; lon: string; lat: string }[];
        const strays = places.filter(({ pcode, lon, lat }) => {
            const town = towns.get(pcode);
            return town && cell(town[4] / 10 / (kx * scale) + minLon, maxLat - town[5] / 10 / scale) !== cell(Number(lon), Number(lat));
        });
        expect(strays.map(({ pcode }) => pcode)).toEqual([]);
    });

    it('never lists two towns a reader could not tell apart', () => {
        const seen = built.towns.towns.map((town) => town.slice(1, 4).join('|'));
        expect(new Set(seen).size).toBe(seen.length);
    });

    it('tells Maarrat al-Numan’s story: dark for 150 months, lit again in May 2025', () => {
        expect(towns.get('C3985')).toEqual(['C3985', 'معرة النعمان', 151, 39, 3259, 3339, 43012, 1049, 45763, 6751, 0, 5, 150]);
    });

    it('shows the same month of every year, the first and the last in the 500 m archive too', () => {
        const shown = built.page.lights.nights.map(({ ym }) => ym);
        expect(shown).toEqual(Array.from({ length: 15 }, (_, i) => `${2012 + i}-10`));
        const archive = detail.months.map(({ ym }) => ym);
        expect(archive).toEqual(expect.arrayContaining([shown[0], shown[14]]));
    });
});

describe('a place renamed since OCHA listed it', () => {
    it('has its name of today', () => {
        const names = new Map(built.towns.towns.map(([code, name]) => [code, name]));
        expect(['C2340', 'C2341', 'C2439', 'C6275'].map((code) => names.get(code))).toEqual(['عدرا العمالية', 'ضاحية الشام', 'قرى الشام', 'السلام']);
    });
});

describe('a published place name', () => {
    const areas = new Set(['خانشيخون', 'منبج', 'حلب']);

    it('drops the area written after it', () => {
        expect(placeName('خان شيخون - خان شيخون', areas)).toBe('خان شيخون');
        expect(placeName('أم جلال - مركز منبج', areas)).toBe('أم جلال');
        expect(placeName('زمار - زمار', areas)).toBe('زمار');
        expect(placeName('جب الخفي_منبج', areas)).toBe('جب الخفي');
    });

    it('keeps both names of a place known by two', () => {
        expect(placeName('غيطل_غيظل', areas)).toBe('غيطل / غيظل');
        expect(placeName('بيت لحم تحتاني__إيتويران', areas)).toBe('بيت لحم تحتاني / إيتويران');
    });

    it('leaves alone a dash that is part of the name', () => {
        expect(placeName('الصخر-هيت', areas)).toBe('الصخر-هيت');
        expect(placeName('القناطر - أورم الكبرى', areas)).toBe('القناطر - أورم الكبرى');
    });
});

describe('a light that came back', () => {
    const months = (...runs: [number, number | null][]) => runs.flatMap(([count, value]) => Array.from({ length: count }, () => value));

    it('was lit in 2012, went dark for years and stayed lit since', () => {
        expect(relight(months([12, 5], [36, 0], [24, 3]), 0.5)).toEqual({ month: 48, dark: 36 });
    });

    it('is not one that was never lit, never dark, dark for a year only, or still dark', () => {
        expect(relight(months([12, 0.1], [36, 0], [24, 3]), 0.5)).toBeNull();
        expect(relight(months([72, 5]), 0.5)).toBeNull();
        expect(relight(months([12, 5], [12, 0], [48, 3]), 0.5)).toBeNull();
        expect(relight(months([12, 5], [60, 0]), 0.5)).toBeNull();
    });

    it('is not one that is a sliver of what it was, or dark in the newest month', () => {
        expect(relight(months([12, 5], [36, 0], [24, 0.9]), 0.5)).toBeNull();
        expect(relight(months([12, 5], [36, 0], [23, 3], [1, 0.4]), 0.5)).toBeNull();
        expect(relight(months([12, 5], [36, 0], [23, 3], [1, null]), 0.5)).toEqual({ month: 48, dark: 36 });
    });

    it('is not told from one bright month, or from a record full of gaps', () => {
        expect(relight(months([12, 5], [36, 0], [1, 9], [23, 0]), 0.5)).toBeNull();
        expect(relight(months([12, 5], [20, null], [16, 0], [24, 3]), 0.5)).toBeNull();
    });
});
