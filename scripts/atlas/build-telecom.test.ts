import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { figureText } from '../../resources/js/Domain/atlas/indicators';
// @ts-expect-error plain ES module, shared with `node scripts/atlas/build-telecom.mjs`
import { buildTelecom, MIN_TESTS, NETWORKS, PATHS, serialise, weightedMedian } from './build-telecom.mjs';

/** The figures of /atlas/telecom are generated: the committed files must match the committed snapshot. */
type Unit = { id: string; level: string; governorate_id: string; name_ar: string };
type Built = {
    values: { quarter: string; units: Unit[]; national: Record<string, { tests: number; excluded_tests: number }>; values: Record<string, Record<string, number>> };
    dots: Record<string, number[]>;
};

let built: Built;
beforeAll(() => {
    built = buildTelecom();
});

describe('the telecom data', () => {
    it('is fresh: rebuilding from the snapshot gives the committed files', () => {
        expect(readFileSync(PATHS.values, 'utf8')).toBe(serialise(built.values));
        expect(readFileSync(PATHS.dots, 'utf8')).toBe(serialise(built.dots));
    });

    it('has the atlas’s 14 governorates and 71 districts', () => {
        const map = JSON.parse(readFileSync('resources/data/atlas-map.json', 'utf8')) as { governorates: { id: string }[] };
        const districts = JSON.parse(readFileSync('resources/data/atlas-districts.json', 'utf8')) as { districts: { id: string }[] };
        const ids = (level: string) => built.values.units.filter((unit) => unit.level === level).map((unit) => unit.id).sort();
        expect(ids('governorate')).toEqual(map.governorates.map((g) => `gov:${g.id}`).sort());
        expect(ids('district')).toEqual(districts.districts.map((d) => `dist:${d.id}`).sort());
    });

    it('gives no figure to a unit with too few tests', () => {
        for (const network of NETWORKS as string[]) {
            for (const unit of built.values.units) {
                const tests = built.values.values[`${network}_tests`][unit.id];
                expect(built.values.values[`${network}_download`][unit.id] !== undefined, `${network} ${unit.id}: ${tests} tests`).toBe(tests >= MIN_TESTS);
            }
        }
    });

    it('counts every test once per level, and leaves out the occupied Golan', () => {
        for (const network of NETWORKS as string[]) {
            for (const level of ['governorate', 'district']) {
                const total = built.values.units.filter((unit) => unit.level === level).reduce((sum, unit) => sum + built.values.values[`${network}_tests`][unit.id], 0);
                expect(total, `${network} ${level}`).toBe(built.values.national[network].tests);
            }
            expect(built.values.national[network].excluded_tests).toBeGreaterThan(0);
        }
        // With the Israeli networks west of the line it read 251.8 Mbps.
        expect(built.values.values.fixed_download['gov:quneitra']).toBeLessThan(20);
    });

    it('packs dots the page can read: in the drawing, with a code under 125', () => {
        for (const network of NETWORKS as string[]) {
            const flat = built.dots[network];
            expect(flat.length % 3).toBe(0);
            for (let i = 0; i < flat.length; i += 3) {
                expect(flat[i] >= 0 && flat[i] <= 10000 && flat[i + 1] >= 0 && flat[i + 1] <= 8310 && flat[i + 2] >= 0 && flat[i + 2] < 125).toBe(true);
            }
        }
    });

    it('weights the median by tests', () => {
        expect(weightedMedian([{ download: 1, tests: 1 }, { download: 5, tests: 10 }, { download: 90, tests: 2 }], 'download')).toBe(5);
        expect(figureText(built.values.values.mobile_download['gov:damascus'], { kind: 'speed', decimals: 1 })).toMatch(/^\d+\.\d$/);
    });
});
