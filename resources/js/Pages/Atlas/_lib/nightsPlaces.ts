import { GOVERNORATES } from '@/Domain/geography/governorates';
import lookupAsset from '../../../../data/atlas-nights-places.json?url&no-inline';
import { codesForMonth, type NightsManifest, type NightsMonth } from './nights';
import { thresholdBins } from './nightsComparison';

interface NightsPlaces {
  version: number;
  signature: number[];
  slugs: string[];
  runs: number[][];
}

export function expandNightsPlaces(lookup: NightsPlaces, grid: NightsManifest['grid']) {
  const { rows, cols, west, east, south, north, cell_lon, cell_lat, frame_width, frame_height } = grid;
  const signature = [rows, cols, west, east, south, north, cell_lon, cell_lat, frame_width, frame_height];
  const known = GOVERNORATES.map(({ id }) => id).sort();
  if (lookup.version !== 1 || lookup.signature.length !== signature.length ||
      signature.some((value, i) => value !== lookup.signature[i]) ||
      known.length !== lookup.slugs.length || known.some((slug, i) => slug !== lookup.slugs[i])) {
    throw new Error('Night lights place index does not match the grid.');
  }

  const offsets = lookup.slugs.map(() => [] as number[]);
  let previousEnd = 0;
  for (const [start, length, place] of lookup.runs) {
    const end = start + length;
    if (![start, length, place].every(Number.isInteger) || start < previousEnd || length < 1 ||
        end > rows * cols || Math.floor(start / cols) !== Math.floor((end - 1) / cols) || !offsets[place]) {
      throw new Error('Invalid night lights place index run.');
    }
    for (let offset = start; offset < end; offset += 1) offsets[place].push(offset);
    previousEnd = end;
  }
  if (offsets.some((cells) => cells.length === 0)) throw new Error('Empty governorate in night lights place index.');
  return new Map(lookup.slugs.map((slug, index) => [slug, offsets[index]]));
}

type PlaceIndex = ReturnType<typeof expandNightsPlaces>;
const loads = new WeakMap<NightsManifest['grid'], Promise<PlaceIndex>>();

export function loadNightsPlaces(grid: NightsManifest['grid'], retry: boolean): Promise<PlaceIndex> {
  const cached = loads.get(grid);
  if (cached) return cached;
  // A failed module URL can remain cached by the browser. Retry via the static asset.
  const source = retry
    ? fetch(lookupAsset, { cache: 'reload' }).then(async (response) => {
        if (!response.ok) throw new Error('Night lights place index request failed.');
        return await response.json() as NightsPlaces;
      })
    : import('../../../../data/atlas-nights-places.json').then((module) => module.default);
  const pending = source.then((lookup) => expandNightsPlaces(lookup, grid)).catch((error: unknown) => {
    loads.delete(grid);
    throw error;
  });
  loads.set(grid, pending);
  return pending;
}

type Share = readonly [number, number];

export interface NightsReading {
  method?: 'prequantized_grid';
  mean: number | null;
  max: number | null;
  lit: Share | null;
  valid: number;
  coverage: number;
  total: number;
}

export function nationalReading(month: NightsMonth): NightsReading {
  return {
    mean: month.mean_radiance,
    max: month.max_radiance,
    lit: [month.lit_share, month.lit_share],
    valid: Math.round(month.valid_share * month.inside_cells),
    coverage: month.valid_share,
    total: month.inside_cells,
  };
}

export function regionalReading(codes: Uint8Array, offsets: readonly number[], values: readonly number[], bins: ReturnType<typeof thresholdBins>): NightsReading {
  let valid = 0;
  let sum = 0;
  let max = 0;
  let above = 0;
  let uncertain = 0;
  for (const offset of offsets) {
    const code = codes[offset];
    if (code === 255) continue;
    const value = values[code];
    valid += 1;
    sum += value;
    max = Math.max(max, value);
    if (bins[code] === 'above') above += 1;
    if (bins[code] === 'uncertain') uncertain += 1;
  }
  return {
    mean: valid ? sum / valid : null,
    max: valid ? max : null,
    lit: valid ? [above / valid, (above + uncertain) / valid] : null,
    valid,
    coverage: valid / offsets.length,
    total: offsets.length,
  };
}

const seriesByGrid = new WeakMap<Uint8Array, Map<string, NightsReading[]>>();

export function regionalSeries(grids: Uint8Array, manifest: NightsManifest, slug: string, offsets: readonly number[]) {
  let cached = seriesByGrid.get(grids);
  if (!cached) {
    cached = new Map();
    seriesByGrid.set(grids, cached);
  }
  let series = cached.get(slug);
  if (!series) {
    const values = manifest.lut.values;
    const bins = thresholdBins(values);
    series = manifest.months.map((_, index) => regionalReading(codesForMonth(grids, manifest, index), offsets, values, bins));
    cached.set(slug, series);
  }
  return series;
}

const monthReadingsByGrid = new WeakMap<Uint8Array, Map<number, Map<string, NightsReading>>>();

/** Every governorate's reading for one month, computed and cached per grid. */
export function regionalReadingsForMonth(
  grids: Uint8Array,
  manifest: NightsManifest,
  monthIndex: number,
  places: ReadonlyMap<string, readonly number[]>,
): Map<string, NightsReading> {
  let byMonth = monthReadingsByGrid.get(grids);
  if (!byMonth) {
    byMonth = new Map();
    monthReadingsByGrid.set(grids, byMonth);
  }
  let readings = byMonth.get(monthIndex);
  if (!readings) {
    const values = manifest.lut.values;
    const bins = thresholdBins(values);
    const codes = codesForMonth(grids, manifest, monthIndex);
    readings = new Map();
    for (const [slug, offsets] of places) {
      readings.set(slug, regionalReading(codes, offsets, values, bins));
    }
    byMonth.set(monthIndex, readings);
  }
  return readings;
}

export function maskNightCodes(codes: Uint8Array, offsets: readonly number[]) {
  const masked = new Uint8Array(codes.length).fill(255);
  for (const offset of offsets) masked[offset] = codes[offset];
  return masked;
}

export function shareDelta(a: Share, b: Share): Share {
  return [(b[0] - a[1]) * 100, (b[1] - a[0]) * 100];
}
