import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain ES module, shared with the atlas fetch scripts
import { GROUPS, UNITS_COLUMNS, aggregateRound, historyRow, mapHistoryHeader, pickSheet, placeHistorical } from './lib/dtm-history.mjs';
// @ts-expect-error plain ES module, shared with the atlas fetch scripts
import { parseCsv } from './lib/text.mjs';

/**
 * The DTM history (scripts/atlas/fetch-dtm-history.mjs): the tolerant reader
 * of the earlier rounds' workbooks, and the committed per-unit snapshots
 * re-checked, so a hand edit fails here before `atlas:import dtm-history`.
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const HISTORY = join(ROOT, 'storage', 'app', 'seed_data', 'atlas', 'dtm-history');

describe('the earlier rounds\' layouts', () => {
  it('finds the location sheet whatever a round called it', () => {
    expect(pickSheet(['Dataset', 'Short Baseline'])).toBe('Short Baseline');
    expect(pickSheet(['Sheet2', 'Sheet1', 'Baseline', 'Since Dec 2024'])).toBe('Baseline');
    expect(pickSheet(['Oct'])).toBe('Oct');
    expect(() => pickSheet(['BaselineAssessment_Feb2025', 'SADD'])).toThrow(/No location sheet/);
  });

  it('maps each spelling of a column, never an "only in" or the combined arrivals', () => {
    const round5 = mapHistoryHeader(['Governorate Pcode', 'District Pcode', 'Sub-district Pcode', 'Admin4 Pcode', 'Location Pcode', 'Latitude', 'Longitude', 'Residents/Host Community', 'Returnees', 'IDPs', 'Arrivals from abroad to place of origin', 'Arrivals from abroad to another place', 'Arrivals', 'Total Population']);
    expect(round5).toMatchObject({ location_pcode: 'Location Pcode', idp_returnees: 'Returnees', arrivals_origin: 'Arrivals from abroad to place of origin' });

    const round20 = mapHistoryHeader(['admin1Pcode', 'admin2Pcode', 'admin3Pcode', 'admin4Pcode', 'Location Pcode', 'Longitude_x', 'Latitude_y', 'Residents', 'IDP Returnees  from December 2024 until now', 'IDP Returnees only in 2026', 'IDPs', 'Arrivals from abroad to place of originfrom December 2024 until now', 'Arrivals from abroad to place of origin only in 2026', 'Arrivals from abroad to another place from December 2024 until now', 'Arrivals from abroad to another place only in 2026', 'Total Population']);
    expect(round20.idp_returnees).toBe('IDP Returnees  from December 2024 until now');
    expect(round20.arrivals_origin).toBe('Arrivals from abroad to place of originfrom December 2024 until now');

    // Round 12: no governorate code and no coordinates, the location code under "Admin 4 Code".
    const round12 = mapHistoryHeader(['Admin 1 name', 'Admin 2 Code', 'Admin 3 Code', 'Admin 4 Code', 'Residents', 'IDP Returnees', 'IDPs', 'Arrivals from abroad to place of origin', 'Arrivals from abroad to another place', 'Total Population']);
    expect(round12).toMatchObject({ location_pcode: 'Admin 4 Code', admin2_pcode: 'Admin 2 Code' });
    expect(round12.lon).toBeUndefined();
    expect(() => mapHistoryHeader(['Location Pcode', 'Residents'])).toThrow(/No single column for/);
  });

  it('reads a row, recovering a shifted code, a missing governorate and an unsaved total', () => {
    const map = mapHistoryHeader(['Governorate Pcode', 'District Pcode', 'Sub-district Pcode', 'Type of location', 'Location Pcode', 'Latitude', 'Longitude', 'Residents/Host Community', 'Returnees', 'IDPs', 'Arrivals from abroad to place of origin', 'Arrivals from abroad to another place', 'Total Population']);
    const base = { 'Governorate Pcode': 'SY02', 'District Pcode': 'SY0205', 'Sub-district Pcode': 'SY020500', Latitude: null, Longitude: null, 'Residents/Host Community': 9420, Returnees: 100, IDPs: 770, 'Arrivals from abroad to place of origin': 373, 'Arrivals from abroad to another place': 108, 'Total Population': 10771 };

    expect(historyRow({ ...base, 'Type of location': 'C1767-10', 'Location Pcode': 'Sheikh Aqil' }, map).row.location_pcode).toBe('C1767-10');
    expect(historyRow({ ...base, 'Type of location': 'Camp', 'Location Pcode': 'SS21_4576' }, map).row.location_pcode).toBe('SS21_4576');
    expect(historyRow({ ...base, 'Type of location': 'Community', 'Location Pcode': 'C1', 'Total Population': null }, map).row.total_population).toBe(10771);
    expect(historyRow({ ...base, 'Type of location': 'Community', 'Location Pcode': 'C1', IDPs: -5 }, map).error).toMatch(/idps/);

    const round12 = mapHistoryHeader(['Admin 2 Code', 'Admin 3 Code', 'Admin 4 Code', 'Residents', 'IDP Returnees', 'IDPs', 'Arrivals from abroad to place of origin', 'Arrivals from abroad to another place', 'Total Population']);
    const { row } = historyRow({ 'Admin 2 Code': 'SY0501', 'Admin 3 Code': 'SY050103', 'Admin 4 Code': 'C3076', Residents: 203, 'IDP Returnees': 955, IDPs: 0, 'Arrivals from abroad to place of origin': 0, 'Arrivals from abroad to another place': 0, 'Total Population': 1133 }, round12);
    expect(row).toMatchObject({ admin1_pcode: 'SY05', location_pcode: 'C3076', lon: null, total_population: 1133 });
  });

  it('places a location where the newest round did, and sums the governorates even when a district is unknown', () => {
    const governorateOf = { SY01: 'damascus', SY02: 'aleppo' };
    const known = new Map([['C1', 'aleppo/afrin']]);
    const locate = { governorateOf, place: () => ({ id: null, reason: 'nowhere' }) };
    const row = (code: string, admin1: string, total: number) => ({ location_pcode: code, admin1_pcode: admin1, residents: total, idps: 0, idp_returnees: 0, arrivals_origin: 0, arrivals_elsewhere: 0, total_population: total });

    expect(placeHistorical(row('C1', 'SY02', 1), { known, locate })).toEqual({ id: 'aleppo/afrin', match: 'newest round' });
    // A code the newest round put in another governorate is not trusted.
    expect(placeHistorical(row('C1', 'SY01', 1), { known, locate }).id).toBeNull();

    const result = aggregateRound([row('C1', 'SY02', 10), row('C2', 'SY02', 5)], { governorateOf, place: (r: { location_pcode: string }) => placeHistorical(r, { known, locate }) });
    expect(result.units.get('gov:aleppo').total_population).toBe(15);
    expect(result.units.get('dist:aleppo/afrin').total_population).toBe(10);
    expect(result.unplaced).toBe(1);
    expect(result.national.total_population).toBe(15);
  });
});

describe('the committed history', () => {
  const rounds = readdirSync(HISTORY).filter((name) => name.startsWith('round-'));

  it('holds rounds 2 to 19, the ones before the current snapshot', () => {
    expect(rounds.map((name) => Number(name.slice(6))).sort((a, b) => a - b)).toEqual([2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 14, 15, 16, 17, 18, 19]);
  });

  it.each(rounds)('%s: its governorates add up to its national totals, and its provenance names it', (name) => {
    const provenance = JSON.parse(readFileSync(join(HISTORY, name, 'provenance.json'), 'utf8'));
    expect(provenance).toMatchObject({ source: 'dtm-baseline', version: name });
    expect(provenance.landing_url).toMatch(/^https:\/\//);
    const text = readFileSync(join(HISTORY, name, 'units.csv'), 'utf8');
    expect(text.slice(0, text.indexOf('\n'))).toBe(UNITS_COLUMNS.join(','));
    const rows = parseCsv(text) as Record<string, string>[];
    expect(rows.filter((r) => r.unit_id.startsWith('gov:'))).toHaveLength(14);
    for (const group of GROUPS as string[]) {
      const sum = rows.filter((r) => r.unit_id.startsWith('gov:')).reduce((total, r) => total + Number(r[group]), 0);
      expect(sum, group).toBe(provenance.totals[group]);
    }
  });
});
