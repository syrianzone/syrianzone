import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain ES module, shared with the atlas fetch scripts
import { districtAssigner } from './lib/assign-district.mjs';
// @ts-expect-error plain ES module, shared with the atlas fetch scripts
import { COUNTS, CSV_COLUMNS, locateDistrict, mapHeader, newestRound, normaliseRow, parseRoundName } from './lib/dtm.mjs';
// @ts-expect-error plain ES module, shared with the atlas fetch scripts
import { HEADER as RAINFALL_HEADER, currentSeason, dekadEnd, dekadsBetween, seasonStart } from './lib/rainfall.mjs';
// @ts-expect-error plain ES module, shared with the atlas fetch scripts
import { parseCsv } from './lib/text.mjs';
// @ts-expect-error plain ES module, shared with the atlas fetch scripts
import { columnIndex, readSheet, readSheetObjects, sheetNames } from './lib/xlsx.mjs';
// @ts-expect-error plain ES module, shared with the atlas fetch scripts
import { lastCompleteMonth } from './fetch-climate.mjs';

/**
 * The atlas's dataset snapshots (doc 05 § Fetch): the readers the fetch
 * scripts use, the one rule that places a point in a district, and the
 * committed snapshots re-checked against both, so a hand edit or a stale
 * snapshot fails here before `atlas:import` reads it. No test touches the
 * network.
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ATLAS = join(ROOT, 'storage', 'app', 'seed_data', 'atlas');
const readJson = (...path: string[]) => JSON.parse(readFileSync(join(...path), 'utf8'));
/** The newest snapshot folder of a source. */
const newest = (folder: string, key: (name: string) => number | string = (name) => name) =>
    readdirSync(join(ATLAS, folder))
        .sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0))
        .at(-1) as string;

type Row = Record<string, string | null>;
type Feature = { properties: { id: string; governorate: string }; geometry: unknown };

const districtsGeojson = readJson(ATLAS, 'districts.geojson') as { features: Feature[] };
const crosswalk = readJson(ATLAS, 'districts.json') as { admin3: Record<string, string>; splits: { admin3: string; districts: string[] }[] };
const governorates = readJson(ROOT, 'resources', 'data', 'governorates.json') as { id: string; pcode: string }[];
const governorateOf = Object.fromEntries(governorates.map((g) => [g.pcode, g.id]));
const assigner = districtAssigner(districtsGeojson);

/** A minimal workbook: one sheet, the XML given. */
function workbook(sheetXml: string, shared: string[] = []): Uint8Array {
    return zipSync({
        'xl/workbook.xml': strToU8(
            '<workbook xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Data &amp; more" sheetId="1" r:id="rId1"/></sheets></workbook>',
        ),
        'xl/_rels/workbook.xml.rels': strToU8('<Relationships><Relationship Id="rId1" Type="worksheet" Target="worksheets/sheet1.xml"/></Relationships>'),
        'xl/sharedStrings.xml': strToU8(`<sst>${shared.map((s) => `<si><t>${s}</t></si>`).join('')}</sst>`),
        'xl/worksheets/sheet1.xml': strToU8(`<worksheet><sheetData>${sheetXml}</sheetData></worksheet>`),
    });
}

describe('lib/xlsx.mjs', () => {
    it('reads shared, inline and formula strings, numbers, booleans and gaps', () => {
        const bytes = workbook(
            '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="inlineStr"><is><t>x &lt; y</t></is></c></row>' +
                '<row r="2"><c r="A2"><v>36.305668</v></c><c r="B2" t="b"><v>1</v></c><c r="D2" t="str"><v>&#1583;&#1605;&#1588;&#1602;</v></c><c r="E2"/></row>',
            ['IDPs'],
        );

        expect(sheetNames(bytes)).toEqual(['Data & more']);
        expect(readSheet(bytes, 'Data & more')).toEqual([
            ['IDPs', null, 'x < y'],
            [36.305668, true, null, 'دمشق'],
        ]);
        expect(() => readSheet(bytes, 'Short baseline')).toThrow('no sheet named "Short baseline"');
    });

    it('keys rows by the header and skips blank rows', () => {
        const bytes = workbook('<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row><row r="2"/><row r="3"><c r="A3"><v>5</v></c></row>', ['a', 'b']);

        expect(readSheetObjects(bytes, 'Data & more')).toEqual({ header: ['a', 'b'], rows: [{ a: 5, b: null }] });
        expect([columnIndex('A1'), columnIndex('Z9'), columnIndex('AB12')]).toEqual([0, 25, 27]);
    });
});

describe('lib/dtm.mjs', () => {
    // The header of Round 20's "Short baseline", as published (double space and all).
    const round20 = [
        'admin1Pcode', 'admin1Name_en', 'admin2Pcode', 'admin2_en', 'admin3Pcode', 'admin3_en', 'admin4Pcode', 'admin4_en',
        'location Type', 'Location Name', 'Location Pcode', 'Longitude_x', 'Latitude_y', 'Residents',
        'IDP Returnees  from December 2024 until now', 'IDP Returnees only in 2026', 'IDPs',
        'Arrivals from abroad to place of originfrom December 2024 until now', 'Arrivals from abroad to place of origin only in 2026',
        'Arrivals from abroad to another place from December 2024 until now', 'Arrivals from abroad to another place only in 2026',
        'Total Population',
    ];

    it("maps Round 20's header, and fails on a renamed column", () => {
        const { map, year } = mapHeader(round20);
        expect(year).toBe(2026);
        expect(map.idp_returnees).toBe('IDP Returnees  from December 2024 until now');
        expect(map.arrivals_origin).toBe('Arrivals from abroad to place of originfrom December 2024 until now');

        expect(() => mapHeader(round20.map((h) => (h === 'IDPs' ? 'Internally displaced' : h)))).toThrow('no column for idps');
        expect(() => mapHeader(round20.map((h) => h.replace('only in 2026', h.startsWith('IDP') ? 'only in 2027' : 'only in 2026')))).toThrow('different years');
    });

    it('checks that the parts add up to Total Population, and reads blanks as 0', () => {
        const { map } = mapHeader(round20);
        const raw = (total: number) =>
            Object.fromEntries(
                round20.map((h) => [h, ({ admin1Pcode: 'SY01', admin2Pcode: 'SY0100', admin3Pcode: 'SY010000', 'Location Pcode': 'C1', Residents: 10, IDPs: 5, 'Total Population': total } as Record<string, unknown>)[h] ?? null]),
            );

        expect(normaliseRow(raw(15), map)).toMatchObject({ residents: 10, idps: 5, idp_returnees: 0, total_population: 15, lon: null });
        expect(() => normaliseRow(raw(16), map)).toThrow('C1: residents + IDPs + IDP returnees + arrivals = 15, but Total Population = 16');
    });

    it('reads the round and month from the resource name, and picks the newest round', () => {
        expect(parseRoundName('Syrian Arab Republic - Baseline Assessment - Round 20 - Sept 2026')).toEqual({ round: 20, period: '2026-09' });
        expect(parseRoundName('Syrian Arab Republic - Baseline Assessment - Round 2 - March 2025')).toEqual({ round: 2, period: '2025-03' });
        expect(parseRoundName('Syrian Arab Republic - Mobility snapshot')).toBeNull();
        expect(newestRound([{ name: '… Baseline Assessment - Round 9 - Oct 2025' }, { name: '… Baseline Assessment - Round 12 - January 2026' }]).round).toBe(12);
    });
});

describe('assigning a point to its district (assign-district.mjs)', () => {
    it('finds the district a point is inside', () => {
        expect(assigner.assign([36.2765, 33.5138])).toEqual({ id: 'damascus', match: 'inside', km: 0 });
        expect(assigner.assign([37.1343, 36.2021]).id).toBe('aleppo/jebel-saman');
    });

    it('takes the nearest district within 2 km, and nothing beyond', () => {
        // Off the coast west of Latakia: 0.01° of longitude is about 0.9 km.
        const coast = districtsGeojson.features.find((f) => f.properties.id === 'latakia/latakia') as Feature;
        const [lon, lat] = (coast.geometry as { coordinates: number[][][] }).coordinates[0].reduce((west, point) => (point[0] < west[0] ? point : west));
        expect(assigner.assign([lon - 0.01, lat])).toMatchObject({ id: 'latakia/latakia', match: 'nearest' });
        expect(assigner.assign([lon - 0.1, lat])).toMatchObject({ id: null });
        expect(assigner.assign([0, 0])).toEqual({ id: null, reason: 'no coordinates' });
    });

    it('keeps to the governorate it is told', () => {
        expect(assigner.assign([36.2765, 33.5138], { governorate: 'damascus' }).id).toBe('damascus');
        expect(assigner.assign([36.2765, 33.5138], { governorate: 'aleppo' }).id).toBeNull();
    });

    it('falls back to swapped coordinates, then to the crosswalk, never across a split', () => {
        const context = { assigner, governorateOf, crosswalk };
        const row = { admin1_pcode: 'SY02', admin3_pcode: 'SY020500', lon: 36.528973, lat: 37.954529 };
        expect(locateDistrict(row, context)).toEqual({ id: 'aleppo/menbij', match: 'swapped' });
        expect(locateDistrict({ ...row, lon: null, lat: null }, context)).toEqual({ id: 'aleppo/menbij', match: 'admin3' });

        const split = crosswalk.splits[0].admin3;
        const governorate = governorates.find((g) => g.pcode === split.slice(0, 4)) as { pcode: string };
        expect(locateDistrict({ admin1_pcode: governorate.pcode, admin3_pcode: split, lon: null, lat: null }, context)).toEqual({
            id: null,
            reason: `no coordinates; ${split} is split between districts`,
        });
    });
});

describe('the committed DTM snapshot', () => {
    const round = newest('dtm', (name) => Number(name.replace('round-', '')));
    const provenance = readJson(ATLAS, 'dtm', round, 'provenance.json');
    const text = readFileSync(join(ATLAS, 'dtm', round, 'locations.csv'), 'utf8');
    const rows = parseCsv(text) as Row[];

    it('has the columns the importer reads and adds up to the provenance totals', () => {
        expect(text.slice(0, text.indexOf('\n')).split(',')).toEqual(CSV_COLUMNS);
        expect(rows).toHaveLength(provenance.locations);
        for (const column of COUNTS) {
            expect(rows.reduce((sum, row) => sum + Number(row[column]), 0), column).toBe(provenance.totals[column]);
        }
        expect(provenance.version).toBe(round);
        expect(provenance.download_url).toMatch(/^https:\/\/data\.humdata\.org\//);
    });

    it('places every location the way the shared rule does today', () => {
        const counts: Record<string, number> = {};
        const differ: string[] = [];
        for (const row of rows) {
            const placed = locateDistrict(
                { ...row, lon: row.lon === null ? null : Number(row.lon), lat: row.lat === null ? null : Number(row.lat) },
                { assigner, governorateOf, crosswalk },
            );
            counts[placed.match] = (counts[placed.match] ?? 0) + 1;
            if (placed.id !== row.district_id || placed.match !== row.district_match) differ.push(`${row.location_pcode}: ${row.district_id} (${row.district_match}) → ${placed.id} (${placed.match})`);
        }

        expect(differ, 'districts.geojson or the rule changed: re-run fetch-dtm.mjs').toEqual([]);
        expect(counts).toEqual(provenance.district_match);
        // Almost every location is placed by its own coordinates.
        expect(counts.inside / rows.length).toBeGreaterThan(0.99);
    });
});

describe('the rainfall season reader', () => {
    const row = (date: string) => ({
        date, adm_level: '1', PCODE: 'SY02', n_pixels: '10',
        rfh: '1', rfh_avg: '2', r1h: '1', r1h_avg: '2', r3h: '1', r3h_avg: '2',
        rfq: '1', r1q: '1', r3q: '100', version: 'final',
    });
    const season = [row('2026-09-01'), row('2026-09-11'), row('2026-09-21')];

    it('reads a complete season', () => {
        expect(currentSeason(RAINFALL_HEADER, season, { governoratePcodes: ['SY02'] }).season.dekads).toBe(3);
    });

    it('rejects a duplicate unit/dekad row rather than summing it twice', () => {
        expect(() => currentSeason(RAINFALL_HEADER, [...season, row('2026-09-21')], { governoratePcodes: ['SY02'] }))
            .toThrow('1:SY02 2026-09-21: the dekad is given twice');
    });
});

describe('the committed rainfall snapshot', () => {
    const dekad = newest('rainfall');
    const provenance = readJson(ATLAS, 'rainfall', dekad, 'provenance.json');
    const text = readFileSync(join(ATLAS, 'rainfall', dekad, 'rainfall.csv'), 'utf8');

    it('is one whole season, as its provenance says', () => {
        const header = text.slice(0, text.indexOf('\n')).split(',');
        const { season } = currentSeason(header, parseCsv(text), { governoratePcodes: governorates.map((g) => g.pcode) });

        expect(header).toEqual(RAINFALL_HEADER);
        expect(season).toEqual(provenance.season);
        expect(season.latest_dekad).toBe(dekad);
        expect(season.governorates).toBe(14);
    });

    it('counts seasons and dekads the Syrian way', () => {
        expect(seasonStart('2026-11-21')).toBe('2026-09-01');
        expect(seasonStart('2027-02-11')).toBe('2026-09-01');
        expect(seasonStart('2026-09-01')).toBe('2026-09-01');
        expect(dekadEnd('2026-02-21')).toBe('2026-02-28');
        expect(dekadEnd('2026-11-11')).toBe('2026-11-20');
        expect(dekadsBetween('2026-09-01', '2026-10-11')).toEqual(['2026-09-01', '2026-09-11', '2026-09-21', '2026-10-01', '2026-10-11']);
    });
});

describe('the committed climate snapshot', () => {
    const month = newest('climate');
    const provenance = readJson(ATLAS, 'climate', month, 'provenance.json');
    const rows = parseCsv(readFileSync(join(ATLAS, 'climate', month, 'climate.csv'), 'utf8')) as Row[];

    it('has every month from 1991 for the 14 capitals', () => {
        const [year, last] = month.split('-').map(Number);
        const months = (year - 1991) * 12 + last;
        expect(provenance.version).toBe(month);
        expect(rows).toHaveLength(14 * months);
        for (const governorate of governorates) {
            const own = rows.filter((row) => row.governorate_id === governorate.id);
            expect(own, governorate.id).toHaveLength(months);
            expect(own[0].month).toBe('1991-01');
            expect(own.at(-1)?.month).toBe(month);
        }
    });

    it('waits six days after a month ends before it counts', () => {
        expect(lastCompleteMonth(new Date('2026-12-10T00:00:00Z'))).toBe('2026-11');
        expect(lastCompleteMonth(new Date('2026-12-03T00:00:00Z'))).toBe('2026-10');
    });
});
