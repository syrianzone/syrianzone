import { readFileSync } from 'node:fs';
import { unzlibSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import manifest from '../../resources/data/atlas-nights.json';
import lookup from '../../resources/data/atlas-nights-places.json';
import { polygonIndex } from './lib/geometry.mjs';
import { indexNightsPlaces, nightsPlaces, serializeNightsPlaces } from './build-nights-places.mjs';

describe('offline night lights place index', () => {
  it('regenerates the reviewed lookup and matches the national mask and every valid grid code', () => {
    expect(serializeNightsPlaces(nightsPlaces())).toBe(readFileSync('resources/data/atlas-nights-places.json', 'utf8'));
    const { grid } = manifest;
    const mask = new Uint8Array(grid.bytes_per_month);
    const counts = Object.fromEntries(lookup.slugs.map((slug) => [slug, 0]));
    let previousEnd = 0;
    for (const [start, length, place] of lookup.runs) {
      expect(start).toBeGreaterThanOrEqual(previousEnd);
      expect(start + length).toBeLessThanOrEqual(mask.length);
      expect(Math.floor(start / grid.cols)).toBe(Math.floor((start + length - 1) / grid.cols));
      mask.fill(place + 1, start, start + length);
      counts[lookup.slugs[place]] += length;
      previousEnd = start + length;
    }
    expect(counts).toEqual({
      aleppo: 1260, damascus: 6, daraa: 232, 'deir-ez-zor': 1531, hama: 697, hasakah: 1464, homs: 2632,
      idlib: 346, latakia: 150, quneitra: 108, raqqa: 1100, 'rural-damascus': 1601, sweida: 391, tartus: 115,
    });
    const border = polygonIndex(JSON.parse(readFileSync('public/assets/population/syria_border.geojson', 'utf8')).features);
    const nationalMask = Uint8Array.from(mask, (_, offset) => {
      const centre = [grid.west + (offset % grid.cols + 0.5) * grid.cell_lon,
        grid.north - (Math.floor(offset / grid.cols) + 0.5) * grid.cell_lat];
      return Number(border.lookup(centre).length > 0);
    });
    expect(mask.map((place) => Number(place > 0))).toEqual(nationalMask);
    expect(nationalMask.reduce((total, inside) => total + inside, 0)).toBe(11633);

    const decoded = unzlibSync(readFileSync('public/assets/atlas/nights/grid.bin'));
    for (const [index, month] of manifest.months.entries()) {
      let valid = 0;
      const start = index * mask.length;
      for (let offset = 0; offset < mask.length; offset++) {
        if (decoded[start + offset] === 255) continue;
        if (!mask[offset]) throw new Error(`Valid cell outside Syria in ${month.ym} at ${offset}`);
        valid++;
      }
      expect(valid).toBe(Math.round(month.inside_cells * month.valid_share));
    }
  }, 15_000);

  it('keeps holes, groups districts by slug and reports gaps and overlaps with coordinates', () => {
    const ring = (west: number, east: number) => [[west, 0], [east, 0], [east, 1], [west, 1], [west, 0]];
    const polygon = (slug: string, west: number, east: number) => ({
      properties: { governorate: slug }, geometry: { type: 'Polygon', coordinates: [ring(west, east)] },
    });
    const grid = { rows: 1, cols: 5, west: 0, north: 1, cell_lon: 1, cell_lat: 1 };
    const hole = [[1.1, 0.1], [1.9, 0.1], [1.9, 0.9], [1.1, 0.9], [1.1, 0.1]];
    const border = [{ geometry: { type: 'MultiPolygon', coordinates: [[ring(0, 3), hole], [ring(4, 5)]] } }];
    const a = polygon('aleppo', 0, 3);
    const b = polygon('homs', 4, 5);
    expect(indexNightsPlaces(grid, ['aleppo', 'homs'], border, [a, a, b])).toEqual([[0, 1, 0], [2, 1, 0], [4, 1, 1]]);
    expect(() => indexNightsPlaces(grid, ['aleppo'], border, [a])).toThrow('4.5, 0.5: no governorate');
    expect(() => indexNightsPlaces(grid, ['aleppo', 'homs'], border, [a, b, polygon('homs', 2, 3)]))
      .toThrow('2.5, 0.5: aleppo, homs');
    expect(() => indexNightsPlaces(grid, ['aleppo'], border, [a, b])).toThrow('4.5, 0.5: homs');
  });
});
