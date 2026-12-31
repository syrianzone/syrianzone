import { unzlibSync } from 'fflate';
import { parseHslToken } from '@/Lib/theme';
import { SYRIAN_MONTHS_AR } from '@/Lib/syrian-date';
import type { NightsEvidence } from './nightsEvidence';
import settings from '../../../../data/atlas-nights-settings.json';

export const LIT_THRESHOLD = settings.lit_threshold;

/**
 * The `/atlas/nights` dataset, built by `scripts/atlas/build-nightlights.py`
 * from NASA Black Marble VNP46A3 (monthly calibrated radiance).
 *
 * Every month is one uint8 grid of the same frame as `/atlas`; the grids are
 * concatenated and zlib-packed in one static asset. The browser decodes the
 * asset once and switches months by slicing it, so the slider never fetches a
 * frame and there are no baked pictures.
 */
export function thresholdBit(bits: Uint8Array, offset: number) {
  return (bits[offset >> 3] & (1 << (offset & 7))) !== 0;
}

export interface NightsMonth {
  ym: string;
  year: number;
  month: number;
  mean_radiance: number;
  lit_share: number;
  max_radiance: number;
  valid_share: number;
  inside_cells: number;
}

export type NightsSeries = 'vnp46a3' | 'vj146a3';

export interface NightsManifest {
  series?: string;
  report?: { sha256: string; asset: string };
  version: number;
  evidence?: NightsEvidence;
  title_ar: string;
  standfirst_ar: string;
  generated_at: string;
  source: {
    name_ar: string;
    name_en: string;
    satellite?: string;
    instrument?: string;
    product?: string;
    collection?: string;
    variable: string;
    quality_variable: string;
    units: string;
    units_ar: string;
    resolution: string;
    agency_ar: string;
    doi: string;
    url: string;
    licence_ar: string;
  };
  method_ar: string;
  grid: {
    cols: number;
    rows: number;
    west: number;
    east: number;
    south: number;
    north: number;
    cell_lon: number;
    cell_lat: number;
    frame_width: number;
    frame_height: number;
    bytes_per_month: number;
    packed_asset: string;
    packed_bytes: number;
    packed_sha256: string;
    sha256?: string;
    encoding: string;
  };
  lut: {
    values: number[];
    nodata: number;
    min: number;
    max: number;
  };
  display: { min: number; max: number };
  months: NightsMonth[];
  skipped_months: { ym: string; reason: string }[];
  tiles: string[];
  count: number;
}

export type Rgb = readonly [number, number, number];

/** The fixed dark-stage ramp tokens (declared in `resources/css/app.css`). */
export const NIGHTS_RAMP_TOKENS = [
  '--nights-ramp-0',
  '--nights-ramp-1',
  '--nights-ramp-2',
  '--nights-ramp-3',
  '--nights-ramp-4',
  '--nights-ramp-5',
  '--nights-ramp-6',
] as const;

/** Decompress the packed monthly grids and check them against the manifest. */
export function decodeGrids(manifest: NightsManifest, packed: Uint8Array): Uint8Array {
  const grids = unzlibSync(packed);
  const expected = manifest.months.length * manifest.grid.bytes_per_month;
  if (grids.length !== expected) {
    throw new Error(`Expected ${expected} bytes of monthly grids, decoded ${grids.length}.`);
  }
  return grids;
}

/** One month's grid slice inside the decoded grids; zero-copy. */
export function codesForMonth(grids: Uint8Array, manifest: NightsManifest, monthIndex: number): Uint8Array {
  const bytes = manifest.grid.bytes_per_month;
  const index = Math.min(Math.max(0, monthIndex), manifest.months.length - 1);
  return grids.subarray(index * bytes, (index + 1) * bytes);
}

/** `تشرين الأول 2026`: Levantine month name, Western digits (AGENTS.md). */
export function monthName(month: Pick<NightsMonth, 'year' | 'month'>): string {
  const name = SYRIAN_MONTHS_AR[month.month - 1] ?? '';
  return `${name} ${month.year}`;
}

/** 0..1 on the log scale between the fixed display limits; null for no-data. */
export function intensityForCode(
  code: number,
  lutValues: readonly number[],
  displayMin: number,
  displayMax: number,
): number | null {
  if (code === 255) return null;
  if (code === 0) return 0;
  const value = lutValues[code] ?? 0;
  return logPosition(value, displayMin, displayMax);
}

export function logPosition(value: number, min: number, max: number): number {
  if (value <= min || !(max > min && min > 0)) return 0;
  return Math.min(1, Math.log(value / min) / Math.log(max / min));
}

/** A 256-entry RGBA colour ramp from ordered stops (0..255 channels). */
export function buildRamp(stops: readonly Rgb[]): Uint8ClampedArray {
  if (stops.length < 2) throw new Error('The ramp needs at least two stops.');
  const out = new Uint8ClampedArray(256 * 4);
  const segments = stops.length - 1;
  for (let i = 0; i < 256; i += 1) {
    const position = (i / 255) * segments;
    const index = Math.min(segments - 1, Math.floor(position));
    const fraction = position - index;
    const from = stops[index];
    const to = stops[index + 1];
    out[i * 4] = Math.round(from[0] + (to[0] - from[0]) * fraction);
    out[i * 4 + 1] = Math.round(from[1] + (to[1] - from[1]) * fraction);
    out[i * 4 + 2] = Math.round(from[2] + (to[2] - from[2]) * fraction);
    out[i * 4 + 3] = 255;
  }
  return out;
}

/** Resolve the fixed ramp from the stage's scoped CSS tokens. */
export function readNightsRamp(style: CSSStyleDeclaration): Uint8ClampedArray | null {
  const stops: Rgb[] = [];
  for (const token of NIGHTS_RAMP_TOKENS) {
    const color = parseHslToken(style.getPropertyValue(token));
    if (!color) return null;
    stops.push([color.r, color.g, color.b]);
  }
  return buildRamp(stops);
}

/**
 * One raw grid code to RGBA: 255 (no data) is transparent; zero and values
 * below the display floor take the first ramp colour; the rest climb the
 * fixed log scale.
 */
export function buildCodeTable(ramp: Uint8ClampedArray, manifest: NightsManifest): Uint8ClampedArray {
  const table = new Uint8ClampedArray(256 * 4);
  const { display, lut } = manifest;
  for (let code = 0; code < 256; code += 1) {
    const intensity = intensityForCode(code, lut.values, display.min, display.max);
    if (intensity === null) {
      table[code * 4 + 3] = 0;
      continue;
    }
    const rampIndex = Math.round(intensity * 255) * 4;
    table[code * 4] = ramp[rampIndex];
    table[code * 4 + 1] = ramp[rampIndex + 1];
    table[code * 4 + 2] = ramp[rampIndex + 2];
    table[code * 4 + 3] = 255;
  }
  return table;
}

/** Fill an `ImageData` at grid resolution from one month's codes. */
export function paintCodes(codes: Uint8Array, table: Uint8ClampedArray, data: Uint8ClampedArray): void {
  for (let i = 0; i < codes.length; i += 1) {
    const code = codes[i] * 4;
    const pixel = i * 4;
    data[pixel] = table[code];
    data[pixel + 1] = table[code + 1];
    data[pixel + 2] = table[code + 2];
    data[pixel + 3] = table[code + 3];
  }
}

export function calendarMonth(month: Pick<NightsMonth, 'year' | 'month'>): number {
  return month.year * 12 + month.month - 1;
}

export function nightsTimeline(months: readonly NightsMonth[]) {
  const ordered = months.map((month, gridIndex) => ({ month, gridIndex, calendar: calendarMonth(month) }))
    .sort((a, b) => a.calendar - b.calendar);
  const start = ordered[0]?.calendar ?? 0;
  return ordered.map((entry) => ({ ...entry, offset: entry.calendar - start }));
}

export type NightsTimelineEntry = ReturnType<typeof nightsTimeline>[number];

export function nearestMonth(entries: readonly NightsTimelineEntry[], offset: number, year?: number) {
  let nearest: NightsTimelineEntry | undefined;
  for (const entry of entries) {
    if (year !== undefined && entry.month.year !== year) continue;
    if (!nearest || Math.abs(entry.offset - offset) < Math.abs(nearest.offset - offset)) nearest = entry;
  }
  return nearest;
}

export function timelineKeyIndex(key: string, index: number, last: number): number | undefined {
  switch (key) {
    case 'ArrowLeft':
    case 'ArrowUp':
      return Math.min(last, index + 1);
    case 'ArrowRight':
    case 'ArrowDown':
      return Math.max(0, index - 1);
    case 'Home':
      return 0;
    case 'End':
      return last;
  }
}

export function radianceTrend(entries: readonly NightsTimelineEntry[], means?: readonly (number | null)[]) {
  const values = means ?? entries.map(({ month }) => month.mean_radiance);
  const max = Math.max(0, ...values.map((value) => value ?? 0));
  // Leave headroom for equal or all-zero series as well as the production record.
  const ceiling = Math.max(0.1, Math.ceil(max * 10) / 10);
  const span = entries.at(-1)?.offset ?? 0;
  return {
    ceiling,
    points: entries.map(({ offset }, index) => {
      const mean = values[index];
      if (mean == null) return null;
      return {
        x: span > 0 ? 1 - offset / span : 1,
        y: 1 - mean / ceiling,
        beginsSegment: index === 0 || values[index - 1] == null || offset - entries[index - 1].offset > 1,
      };
    }),
  };
}

export function sameMonthAcrossYears(entries: readonly NightsTimelineEntry[], month: number, bounds?: [number, number]) {
  const start = bounds?.[0] ?? entries[0]?.calendar;
  const end = bounds?.[1] ?? entries.at(-1)?.calendar;
  if (start === undefined || end === undefined) return [];
  const first = bounds ? Math.ceil((start - month + 1) / 12) : Math.floor(start / 12);
  const last = bounds ? Math.floor((end - month + 1) / 12) : Math.floor(end / 12);
  const matches = new Map(entries.filter((entry) => entry.month.month === month).map((entry) => [entry.month.year, entry]));
  return Array.from({ length: last - first + 1 }, (_, index) => {
    const year = first + index;
    return { year, entry: matches.get(year) };
  });
}

/** Dates of this month within the published record, including unavailable composites. */
export function nightsMonthGroup(
  entries: readonly NightsTimelineEntry[],
  month: number,
  skipped: readonly { ym: string }[] = [],
) {
  if (!entries.length) return [];
  let start = entries[0].calendar;
  let end = entries[entries.length - 1].calendar;
  for (const { ym } of skipped) {
    const [year, month] = ym.split('-').map(Number);
    const date = calendarMonth({ year, month });
    start = Math.min(start, date);
    end = Math.max(end, date);
  }
  return sameMonthAcrossYears(entries, month, [start, end]);
}

export function nearestNightsMonthOfYear(entries: readonly NightsTimelineEntry[], month: number, year: number) {
  const matches = entries.filter((entry) => entry.month.month === month);
  return nearestMonth(matches, calendarMonth({ year, month }) - (entries[0]?.calendar ?? 0));
}
