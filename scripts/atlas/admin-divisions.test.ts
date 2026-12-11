import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain ES module, shared with the atlas fetch scripts
import { countLocalities, districtFacts } from './lib/admin-divisions.mjs';
// @ts-expect-error plain ES module, shared with the atlas fetch scripts
import { decodeRows, parseViewUrl } from './lib/powerbi.mjs';
// @ts-expect-error plain ES module, shared with the atlas fetch scripts
import { csvLine, foldName, normaliseText, parseCsv } from './lib/text.mjs';

/**
 * districts.json is reviewed by hand, but its sub-district lists and counts
 * are facts of the committed snapshot of the official report. These tests keep
 * the two equal, re-check the snapshot against the report's own national
 * table, and pin the Power BI decoder the snapshot was read with.
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ATLAS = join(ROOT, 'storage', 'app', 'seed_data', 'atlas');
const readJson = (...path: string[]) => JSON.parse(readFileSync(join(...path), 'utf8'));

type Row = Record<string, string | null>;
type District = {
    id: string;
    governorate: string;
    name_ar: string;
    status: string;
    ocha_pcode: string | null;
    carved_from: string[] | null;
    nahiyas: string[];
    counts: Record<string, number>;
};

const crosswalk = readJson(ATLAS, 'districts.json') as {
    as_of: string;
    districts: District[];
    admin3: Record<string, string>;
    splits: { admin3: string; districts: string[] }[];
    displaced_units: { governorate: string; class: string; host_district: string }[];
};
const report = readJson(ATLAS, 'admin-divisions', crosswalk.as_of, 'report.json') as {
    national: Record<string, Record<string, number>>;
    tables: Record<string, { governorate_code: string; rows: number }>;
};
const localities = parseCsv(readFileSync(join(ATLAS, 'admin-divisions', crosswalk.as_of, 'localities.csv'), 'utf8')) as Row[];
const governorates = readJson(ROOT, 'resources', 'data', 'governorates.json') as { id: string; national_id_prefix: string }[];
const codeOf = Object.fromEntries(governorates.map((g) => [g.id, g.national_id_prefix]));

describe('the committed snapshot of the report', () => {
    it('holds every row the report holds, table by table', () => {
        for (const [table, info] of Object.entries(report.tables)) {
            expect(localities.filter((row) => row.table === table), table).toHaveLength(info.rows);
        }
    });

    it("reproduces each governorate's row of the national table", () => {
        for (const info of Object.values(report.tables)) {
            const counts = countLocalities(localities.filter((row) => row.governorate_code === info.governorate_code));
            const expected = report.national[info.governorate_code];
            for (const key of ['districts', 'subdistricts', 'cities', 'towns', 'municipalities']) {
                expect(counts[key], `${info.governorate_code} ${key}`).toBe(expected[key]);
            }
        }
        expect(report.national['00']).toMatchObject({ districts: 70, subdistricts: 300, cities: 158, towns: 573, municipalities: 725 });
    });
});

describe('districts.json', () => {
    const facts = districtFacts(localities) as Map<string, { nahiyas: string[]; counts: Record<string, number> }>;

    it('lists exactly the 70 districts of the snapshot, each with its sub-districts and counts', () => {
        expect(crosswalk.districts).toHaveLength(70);
        expect(new Set(crosswalk.districts.map((d) => `${codeOf[d.governorate]}|${d.name_ar}`))).toEqual(new Set(facts.keys()));
        for (const district of crosswalk.districts) {
            const fact = facts.get(`${codeOf[district.governorate]}|${district.name_ar}`)!;
            expect(district.nahiyas, district.id).toEqual(fact.nahiyas);
            expect(district.counts, district.id).toEqual(fact.counts);
        }
    });

    it('has unique ids of the form <governorate>/<slug>', () => {
        const ids = crosswalk.districts.map((d) => d.id);
        expect(new Set(ids).size).toBe(ids.length);
        for (const district of crosswalk.districts) {
            expect(district.id).toMatch(new RegExp(`^${district.governorate}/[a-z0-9-]+$`));
        }
    });

    it('records the Golan displaced units once, under Quneitra, hosted in a real district', () => {
        const ids = new Set(crosswalk.districts.map((d) => d.id));
        expect(crosswalk.displaced_units).toHaveLength(12);
        for (const unit of crosswalk.displaced_units) {
            expect(unit.governorate).toBe('quneitra');
            expect(ids.has(unit.host_district), unit.host_district).toBe(true);
        }
    });

    it('derives each status from the crosswalk', () => {
        const admin3 = parseCsv(readFileSync(join(ATLAS, 'cod-ab', 'admin3.csv'), 'utf8')) as Row[];
        const adm2Of = Object.fromEntries(admin3.map((row) => [row.pcode, row.adm2_pcode]));
        const members = new Map<string, string[]>();
        const add = (district: string, pcode: string) => members.set(district, [...(members.get(district) ?? []), pcode]);
        Object.entries(crosswalk.admin3).forEach(([pcode, district]) => add(district, pcode));
        crosswalk.splits.forEach((split) => split.districts.forEach((district) => add(district, split.admin3)));

        for (const district of crosswalk.districts) {
            const pcodes = members.get(district.id) ?? [];
            const adm2 = [...new Set(pcodes.map((p) => adm2Of[p]))].sort();
            const whole = (code: string) => admin3.filter((row) => row.adm2_pcode === code).every((row) => pcodes.includes(row.pcode!) && !crosswalk.splits.some((s) => s.admin3 === row.pcode));
            expect(pcodes.length, district.id).toBeGreaterThan(0);
            if (district.status === '1:1') expect(adm2.length === 1 && whole(adm2[0]), district.id).toBe(true);
            if (district.status === 'reduced') expect(adm2.length === 1 && !whole(adm2[0]), district.id).toBe(true);
            if (district.status === 'grown') expect(adm2.length > 1 && whole(district.ocha_pcode!), district.id).toBe(true);
            if (district.status === 'new' || district.status === 'reconstituted') expect(district.carved_from, district.id).toEqual(adm2);
            if (district.ocha_pcode) expect(adm2, district.id).toContain(district.ocha_pcode);
        }
    });
});

describe('the Power BI reader', () => {
    it('reads the resource key from a view link', () => {
        const r = Buffer.from(JSON.stringify({ k: 'key-1', t: 'tenant-1', c: 9 })).toString('base64');
        expect(parseViewUrl(`https://app.powerbi.com/view?r=${r}`)).toEqual({ key: 'key-1', tenant: 'tenant-1' });
    });

    it('decodes repeats, nulls, dictionaries and counts, including masks wider than 32 bits', () => {
        const columns = Array.from({ length: 34 }, (_, i) => `c${i}`);
        const schema = [...columns.map((_, i) => ({ N: `G${i}`, T: 1, ...(i === 0 ? { DN: 'D0' } : {}) })), { N: 'M0', T: 4 }];
        const ds = {
            ValueDicts: { D0: ['حلب', 'إدلب'] },
            PH: [
                {
                    DM0: [
                        { S: schema, C: [0, ...columns.slice(1).map((_, i) => `v${i + 1}`), 1] },
                        // c0 from the dictionary; c1–c32 repeat (bits 1–32); c33 null (bit 33); count 2.
                        { C: [1, 2], R: 2 ** 33 - 2, Ø: 2 ** 33 },
                    ],
                },
            ],
        };
        const rows = decodeRows(ds, columns, { counted: true });

        expect(rows).toHaveLength(3);
        expect(rows[0]).toMatchObject({ c0: 'حلب', c1: 'v1', c32: 'v32', c33: 'v33' });
        expect(rows[1]).toMatchObject({ c0: 'إدلب', c1: 'v1', c32: 'v32', c33: null });
        expect(rows[2]).toEqual(rows[1]);
    });
});

describe('text helpers', () => {
    it('folds Arabic place names for matching only', () => {
        expect(foldName('مركز منطقة الأتارب')).toBe(foldName('أتارب'));
        expect(foldName('معرة النعمان')).toBe(foldName('معرّة النعمان'));
        expect(foldName('حماة')).toBe(foldName('حماه'));
        expect(normaliseText('  دير  الزور‏ ')).toBe('دير الزور');
    });

    it('round-trips CSV with quotes, commas and new lines', () => {
        const text = `${csvLine(['a', 'b'])}\n${csvLine(['x, "y"', 'line\nbreak'])}\n`;
        expect(parseCsv(text)).toEqual([{ a: 'x, "y"', b: 'line\nbreak' }]);
    });
});
