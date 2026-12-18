import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import manifest from '../../../../data/atlas-nights.json';
import lookup from '../../../../data/atlas-nights-places.json';
import { decodeGrids, nightsTimeline } from './nights';
import { nightsCsv, nightsMonthlyRows } from './nightsCsv';
import { expandNightsPlaces, nationalReading, regionalSeries } from './nightsPlaces';

function readRows(contents: string) {
  const [header, ...records] = contents.replace(/^\uFEFF/, '').trimEnd().split('\r\n');
  const keys = header.split(',');
  return records.map((row) => Object.fromEntries(row.split(',').map((cell, index) => [keys[index], cell])));
}

describe('Atlas Nights monthly CSV', () => {
  const entries = nightsTimeline(manifest.months);

  it('keeps national manifest precision and provenance without requesting the grid', () => {
    const rows = nightsMonthlyRows(entries, manifest.months.map(nationalReading));
    const file = nightsCsv(rows, manifest)!;
    expect(file.filename).toBe('atlas-nights-vnp46a3-syria-2012-01-2026-10.csv');
    expect(file.contents.charCodeAt(0)).toBe(0xfeff);
    const parsed = readRows(file.contents);
    expect(parsed.map(({ ym }) => ym)).toEqual(entries.map(({ month }) => month.ym));
    const index = entries.findIndex(({ month }) => month.ym === '2026-10');
    const displayed = rows[index].reading!;
    expect(parsed[index]).toEqual({
      scope: 'syria', ym: '2026-10', method: 'manifest',
      mean_nw_cm2_sr: String(displayed.mean), max_nw_cm2_sr: String(displayed.max),
      lit_share: String(displayed.lit?.[0]), lit_share_low: '', lit_share_high: '', threshold_nw_cm2_sr: '0.5',
      inside_cells: String(displayed.total), valid_share: String(displayed.coverage),
      source_doi: manifest.source.doi, generated_at: manifest.generated_at, grid_digest: manifest.grid.sha256,
      series: manifest.series, satellite: manifest.source.satellite, instrument: manifest.source.instrument,
      source_product: manifest.source.product, source_collection: manifest.source.collection,
    });
  });

  it('writes the same regional estimates and bounds as the table', () => {
    const gov = 'aleppo';
    const packed = readFileSync(new URL('../../../../../public/assets/atlas/nights/grid.bin', import.meta.url));
    const offsets = expandNightsPlaces(lookup, manifest.grid).get(gov)!;
    const readings = regionalSeries(decodeGrids(manifest, packed), manifest, gov, offsets);
    const rows = nightsMonthlyRows(entries, readings);
    const file = nightsCsv(rows, manifest, gov)!;
    expect(file.filename).toBe('atlas-nights-vnp46a3-aleppo-2012-01-2026-10.csv');
    const index = entries.findIndex(({ month }) => month.ym === '2026-10');
    const displayed = rows[index].reading!;
    expect(readRows(file.contents)[index]).toMatchObject({
      scope: gov, method: 'decoded_grid', mean_nw_cm2_sr: String(displayed.mean), max_nw_cm2_sr: String(displayed.max),
      lit_share: '', lit_share_low: String(displayed.lit?.[0]), lit_share_high: String(displayed.lit?.[1]),
      inside_cells: String(offsets.length), valid_share: String(displayed.coverage),
    });
    expect(nightsCsv(nightsMonthlyRows(entries), manifest, gov)).toBeUndefined();
    expect(nightsCsv(rows, manifest, '__proto__')).toBeUndefined();
  });

  it('writes empty measurements for missing data, preserves zeros, and escapes trusted metadata', () => {
    const dates = nightsTimeline(manifest.months.slice(0, 2).reverse());
    const rows = nightsMonthlyRows(dates, [
      { mean: 0, max: 0, lit: [0, 0], valid: 1, total: 1, coverage: 1 },
      { mean: null, max: null, lit: null, valid: 0, total: 1, coverage: 0 },
    ]);
    const file = nightsCsv(rows, manifest, 'damascus')!;
    const [missing, zero] = readRows(file.contents);
    expect(missing).toMatchObject({ ym: '2012-01', mean_nw_cm2_sr: '', max_nw_cm2_sr: '', lit_share_low: '', lit_share_high: '', valid_share: '0' });
    expect(zero).toMatchObject({ ym: '2012-02', mean_nw_cm2_sr: '0', max_nw_cm2_sr: '0', lit_share_low: '0', lit_share_high: '0', valid_share: '1' });
    const quoted = nightsCsv(rows, { ...manifest, generated_at: 'with "quotes",\r\nand newline' }, 'damascus')!;
    expect(quoted.contents).toContain('"with ""quotes"",\r\nand newline"');
  });
});
