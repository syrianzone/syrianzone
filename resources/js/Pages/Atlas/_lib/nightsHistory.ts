import { formatNumber } from '@/Lib/number';
import { fillNightsCopy, nightsCopy } from './nightsCopy';
import { intensityForCode, NIGHTS_RAMP_TOKENS, type NightsManifest, type NightsTimelineEntry } from './nights';
import { type fitNightsMap } from './nightsMap';

type Grid = NightsManifest['grid'];

export function cellOffset(grid: Grid, col: number, row: number, mask: ReadonlySet<number>) {
  if (!Number.isInteger(col) || !Number.isInteger(row) || col < 0 || row < 0 || col >= grid.cols || row >= grid.rows) return;
  const offset = row * grid.cols + col;
  return mask.has(offset) ? offset : undefined;
}

export function nightsCellAt(grid: Grid, x: number, y: number, mask: ReadonlySet<number>) {
  return cellOffset(grid, Math.floor(x * grid.cols / grid.frame_width), Math.floor(y * grid.rows / grid.frame_height), mask);
}

export function nightsPointerCell(grid: Grid, fit: ReturnType<typeof fitNightsMap>, x: number, y: number, mask: ReadonlySet<number>) {
  const box = fit.viewport;
  if (!fit.scale || x < box.x || y < box.y || x >= box.x + box.w || y >= box.y + box.h) return;
  const point = fit.toDrawing(x, y);
  return nightsCellAt(grid, point.x, point.y, mask);
}

export function nightsCellBox(grid: Grid, offset: number) {
  const w = grid.frame_width / grid.cols;
  const h = grid.frame_height / grid.rows;
  return { x: (offset % grid.cols) * w, y: Math.floor(offset / grid.cols) * h, w, h };
}

export function cellSeries(grids: Uint8Array, { grid, months }: NightsManifest, offset: number) {
  return months.map((_, index) => grids[index * grid.bytes_per_month + offset]);
}

export function cellCalendar(entries: readonly NightsTimelineEntry[], codes: readonly number[]) {
  const byDate = new Map(entries.map((entry) => [entry.calendar, entry]));
  const first = entries[0];
  const last = entries.at(-1);
  if (!first || !last) return { years: [], rows: [] };
  const years = Array.from({ length: last.month.year - first.month.year + 1 }, (_, index) => first.month.year + index);
  const rows = Array.from({ length: 12 }, (_, month) => years.map((year) => {
    const date = year * 12 + month;
    const entry = byDate.get(date);
    return { year, entry, code: entry && codes[entry.gridIndex], outside: date < first.calendar || date > last.calendar };
  }));
  return { years, rows };
}

export function cellValue(code: number, manifest: NightsManifest) {
  if (code === manifest.lut.nodata) return nightsCopy.cellValueMissing;
  const value = manifest.lut.values[code];
  if (code === 0) return nightsCopy.cellValueZero;
  if (value < manifest.display.min) return fillNightsCopy(nightsCopy.cellValueBelowFloor, {
    value: formatNumber(value, 4), min: manifest.display.min,
  });
  return fillNightsCopy(nightsCopy.cellValueNear, { value: formatNumber(value, 1) });
}

export function cellIntensity(code: number, manifest: NightsManifest) {
  return intensityForCode(code, manifest.lut.values, manifest.display.min, manifest.display.max);
}

export function nightsCellColor(intensity: number) {
  const position = Math.round(intensity * 255) / 255 * (NIGHTS_RAMP_TOKENS.length - 1);
  const from = Math.min(NIGHTS_RAMP_TOKENS.length - 2, Math.floor(position));
  return `color-mix(in srgb, hsl(var(${NIGHTS_RAMP_TOKENS[from]})), hsl(var(${NIGHTS_RAMP_TOKENS[from + 1]})) ${(position - from) * 100}%)`;
}
