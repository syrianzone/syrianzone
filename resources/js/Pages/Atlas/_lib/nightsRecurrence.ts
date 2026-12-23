import { formatNumber } from '@/Lib/number';
import { codesForMonth, thresholdBit, type NightsManifest, type nightsMonthGroup } from './nights';
import { NO_NIGHT_CATEGORY, type thresholdBins } from './nightsComparison';

export const RECURRENCE_CLASSES = ['zero', 'rare', 'occasional', 'frequent', 'all', 'uncertain', 'missing'] as const;
export type RecurrenceClass = typeof RECURRENCE_CLASSES[number];
export type NightsMonthGroup = ReturnType<typeof nightsMonthGroup>;

const UNCERTAIN = RECURRENCE_CLASSES.indexOf('uncertain');
const MISSING = RECURRENCE_CLASSES.indexOf('missing');

function recurrenceBucket(count: number, years: number) {
  if (count === 0) return 0;
  if (count * 3 < years) return 1;
  if (count * 3 < years * 2) return 2;
  return count < years ? 3 : 4;
}

export function classifyNightRecurrence(frames: readonly Uint8Array[], offset: number, bins: ReturnType<typeof thresholdBins>, planes?: readonly Uint8Array[]) {
  let lit = 0;
  let uncertain = 0;
  for (const [index, frame] of frames.entries()) {
    if (frame[offset] === 255) return MISSING;
    const bin = planes?.length === frames.length ? (thresholdBit(planes[index], offset) ? 'above' : 'below') : bins[frame[offset]];
    if (bin === undefined) return MISSING;
    if (bin === 'above') lit += 1;
    if (bin === 'uncertain') uncertain += 1;
  }
  const low = recurrenceBucket(lit, frames.length);
  const high = recurrenceBucket(lit + uncertain, frames.length);
  return low === high ? low : UNCERTAIN;
}

const cache = new WeakMap<Uint8Array, WeakMap<readonly number[], Map<string, Uint8Array>>>();

export function recurrenceCells(grids: Uint8Array, manifest: NightsManifest, calendarMonth: number, group: NightsMonthGroup,
  mask: readonly number[], bins: ReturnType<typeof thresholdBins>, planes?: readonly Uint8Array[]) {
  if (group.length < 2) return undefined;
  const key = [manifest.source.doi, manifest.grid.packed_sha256, planes ? 'prequantized_grid' : 'log-bin-interval-v1', calendarMonth,
    group.map(({ entry }) => entry?.gridIndex ?? '-').join(',')].join(':');
  let footprints = cache.get(grids);
  if (!footprints) {
    footprints = new WeakMap();
    cache.set(grids, footprints);
  }
  let groups = footprints.get(mask);
  if (!groups) {
    groups = new Map();
    footprints.set(mask, groups);
  }
  const cached = groups.get(key);
  if (cached) return cached;

  const cells = new Uint8Array(manifest.grid.bytes_per_month).fill(NO_NIGHT_CATEGORY);
  const records = group.flatMap(({ entry }) => entry ? [codesForMonth(grids, manifest, entry.gridIndex)] : []);
  for (const offset of mask) {
    cells[offset] = records.length === group.length ? classifyNightRecurrence(records, offset, bins, planes) : MISSING;
  }
  groups.set(key, cells);
  return cells;
}

export function recurrenceCounts(cells: Uint8Array, mask: readonly number[]) {
  const counts: Record<RecurrenceClass, number> = { zero: 0, rare: 0, occasional: 0, frequent: 0, all: 0, uncertain: 0, missing: 0 };
  for (const offset of mask) counts[RECURRENCE_CLASSES[cells[offset]]] += 1;
  return counts;
}

export function recurrenceLegend(years: number) {
  const oneThird = Math.ceil(years / 3);
  const twoThirds = Math.ceil(years * 2 / 3);
  const ranges = [[0, 0], [1, oneThird - 1], [oneThird, twoThirds - 1], [twoThirds, years - 1], [years, years]];
  const rows = ranges.flatMap(([low, high], index) => {
    if (high < low) return [];
    const count = low === high ? formatNumber(low, 0) : `${formatNumber(low, 0)}–${formatNumber(high, 0)}`;
    const label = low === years ? `كل السنوات (${count})` : count;
    return [{ category: RECURRENCE_CLASSES[index], label, numeric: low < years }];
  });
  return [...rows, { category: 'uncertain', label: 'بين فئتين', numeric: false }, { category: 'missing', label: 'بيانات ناقصة', numeric: false }] as const;
}
