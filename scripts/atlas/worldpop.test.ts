import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain ES module, shared with the atlas fetch scripts
import { parseCsv } from './lib/text.mjs';

/**
 * The committed WorldPop snapshot (scripts/atlas/fetch-worldpop.mjs) re-checked:
 * every unit has a figure, the districts add up to their governorate, and the
 * total is the grid's, so a hand edit fails before `atlas:import worldpop`.
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DIR = join(ROOT, 'storage', 'app', 'seed_data', 'atlas', 'worldpop');
const geojson = JSON.parse(readFileSync(join(ROOT, 'storage', 'app', 'seed_data', 'atlas', 'districts.geojson'), 'utf8'));

describe.each(readdirSync(DIR))('worldpop/%s', (year) => {
  const provenance = JSON.parse(readFileSync(join(DIR, year, 'provenance.json'), 'utf8'));
  const rows = parseCsv(readFileSync(join(DIR, year, 'units.csv'), 'utf8')) as { unit_id: string; population: string }[];
  const people = new Map(rows.map((row) => [row.unit_id, Number(row.population)]));

  it('names its source and covers the 14 governorates and every district', () => {
    expect(provenance).toMatchObject({ source: 'worldpop', version: year, licence: 'CC BY 4.0' });
    expect(provenance.download_url).toMatch(/^https:\/\/data\.worldpop\.org\//);
    expect(rows.filter((row) => row.unit_id.startsWith('gov:'))).toHaveLength(14);
    for (const feature of geojson.features) expect(people.has(`dist:${feature.properties.id}`), feature.properties.id).toBe(true);
  });

  it('adds up: districts to their governorate, governorates to the grid', () => {
    const byGovernorate = new Map<string, number>();
    for (const feature of geojson.features) {
      const id = `gov:${feature.properties.governorate}`;
      byGovernorate.set(id, (byGovernorate.get(id) ?? 0) + (people.get(`dist:${feature.properties.id}`) ?? 0));
    }
    for (const [id, sum] of byGovernorate) expect(Math.abs(sum - (people.get(id) ?? 0)), id).toBeLessThanOrEqual(71);
    const national = [...people].filter(([id]) => id.startsWith('gov:')).reduce((sum, [, n]) => sum + n, 0);
    expect(Math.abs(national + provenance.unplaced - provenance.grid_total)).toBeLessThanOrEqual(14);
  });
});
