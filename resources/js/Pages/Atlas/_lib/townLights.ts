import { unzlibSync } from 'fflate';
import detail from '../../../../data/atlas-nights-detail.json';
import { TOWNS_PAGE, type Town } from '@/Domain/atlas/towns';
import { unproject } from './geometry';
import type { Glow, LightArea } from './lightLayer';
import { logPosition } from './nights';
import { detailCodeAt, fetchNightsDetail, nightsDetailGeometry, type NightsDetailManifest, type NightsDetailPlane } from './nightsDetail';

const { lights } = TOWNS_PAGE;
const DETAIL = detail as NightsDetailManifest;

const { grid } = lights;
/** The fine grid of 500 m cells, and the wide one of about 4 km that every year has. */
export const FINE: LightArea = {
  cols: DETAIL.grid.cols,
  rows: DETAIL.grid.rows,
  west: DETAIL.grid.first_lon - DETAIL.grid.step_lon / 2,
  north: DETAIL.grid.first_lat - DETAIL.grid.step_lat / 2,
  across: DETAIL.grid.cols * DETAIL.grid.step_lon,
  down: DETAIL.grid.rows * DETAIL.grid.step_lat,
};
export const WIDE: LightArea = { cols: grid.cols, rows: grid.rows, west: grid.west, north: grid.north, across: grid.cols * grid.cell_lon, down: -grid.rows * grid.cell_lat };
/** The nights the map shows: one October a year. */
export const TOWN_NIGHTS = lights.nights.map(({ ym }) => ym);
/** The last of them before the returns. */
export const LAST_DARK = TOWN_NIGHTS.findLastIndex((ym) => ym < TOWNS_PAGE.since);
/** The part of the 500 m grid around a town that its picture shows, about 68 km by 61 km. */
export const WINDOW = { cols: 176, rows: 132 };

/** How bright a raw code is drawn, 0..255 on the log scale of `/atlas/nights`; no reading is drawn dark. */
const BRIGHTNESS = Uint8Array.from(lights.radiance, (radiance, code) =>
  code === lights.nodata ? 0 : Math.round(logPosition(radiance, lights.display.min, lights.display.max) * 255));

/** The cell of the 500 m grid a town stands in. */
export function cellOf(town: Pick<Town, 'x' | 'y'>) {
  const { x, y, stepX, stepY } = nightsDetailGeometry(DETAIL.grid);
  return { col: Math.floor((town.x - x) / stepX), row: Math.floor((town.y - y) / stepY) };
}

/** The towns whose light came back: where, how far their gold reaches in 500 m cells, and in which month. */
export const returnedLights = (towns: Town[]) => towns.flatMap((town) => (town.relit && town.population > 0
  ? [{ ...cellOf(town), reach: 5 + Math.min(9, Math.sqrt(town.population) / 22), month: town.relit.monthsAfter }]
  : []));

const clamp = (value: number) => Math.max(0, Math.min(1, value));

/** The gold of the lights that were back by a month; while it plays each one after the month it starts from flares as it comes on. */
export const glowsAt = (returned: ReturnType<typeof returnedLights>, clock: number, playing: boolean, from = -1): Glow[] =>
  returned.map(({ month, ...place }) => {
    const arriving = playing && month > from;
    return {
      ...place,
      shown: clamp((clock - month) * 2.5 + (arriving ? 0 : 1)),
      flash: arriving && clock >= month ? Math.max(0, 1 - (clock - month) / 1.8) : 0,
    };
  });

/** How gold a cell is at a distance from a returned light, 0..1. */
export const goldAt = (distance: number, reach: number) => Math.min(1, 1.5 * Math.exp(-((distance / reach) ** 2)));

/** A whole night's brightness; the neighbours' side of the border stays dark. */
export function planeBrightness({ codes, inside }: NightsDetailPlane): Uint8Array {
  return codes.map((code, i) => (inside[i >> 3] & (1 << (i & 7)) ? BRIGHTNESS[code] : 0));
}

/** The part of a fine night around a town, `WINDOW` cells. */
export function townWindow(town: Town, plane: NightsDetailPlane): Uint8Array {
  const { col, row } = cellOf(town);
  return Uint8Array.from({ length: WINDOW.cols * WINDOW.rows }, (_, i) =>
    BRIGHTNESS[detailCodeAt(plane, col - WINDOW.cols / 2 + (i % WINDOW.cols), row - WINDOW.rows / 2 + Math.floor(i / WINDOW.cols)) ?? lights.nodata]);
}

/** Every year's wide cells, one October after the other. */
export type Years = Uint8Array;

export async function loadYears(): Promise<Years> {
  const response = await fetch(lights.asset);
  if (!response.ok) throw new Error(`The nights answered ${response.status}.`);
  const years = unzlibSync(new Uint8Array(await response.arrayBuffer()));
  if (years.length !== TOWN_NIGHTS.length * WIDE.cols * WIDE.rows) throw new Error('The nights are not whole.');
  return years;
}

const yearOf = (years: Years, index: number) => years.subarray(index * WIDE.cols * WIDE.rows, (index + 1) * WIDE.cols * WIDE.rows);

export const yearBrightness = (years: Years, index: number): Uint8Array => yearOf(years, index).map((code) => BRIGHTNESS[code]);

/** A town's light in every year: the reading over it, or on the border the nearest one beside it. */
export function townYears(town: Pick<Town, 'x' | 'y'>, years: Years): (number | null)[] {
  const [lon, lat] = unproject(town.x, town.y);
  const [x, y] = [(lon - WIDE.west) / grid.cell_lon, (WIDE.north - lat) / grid.cell_lat];
  const [col, row] = [Math.floor(x), Math.floor(y)];
  const beside = [0, 1, 2, 3, 4, 5, 6, 7, 8]
    .map((i) => ({ col: col - 1 + (i % 3), row: row - 1 + Math.floor(i / 3) }))
    .filter((cell) => cell.col >= 0 && cell.col < WIDE.cols && cell.row >= 0 && cell.row < WIDE.rows)
    .sort((a, b) => Math.hypot(a.col + 0.5 - x, a.row + 0.5 - y) - Math.hypot(b.col + 0.5 - x, b.row + 0.5 - y));
  const own = beside.findIndex((cell) => cell.col === col && cell.row === row);
  const cells = [...beside.splice(own, own < 0 ? 0 : 1), ...beside];
  return TOWN_NIGHTS.map((_, i) => {
    const codes = yearOf(years, i);
    const found = cells.map((cell) => codes[cell.row * WIDE.cols + cell.col]).find((code) => code !== lights.nodata);
    return found === undefined ? null : lights.radiance[found];
  });
}

const pending = new Map<string, Promise<NightsDetailPlane>>();

/** One night of the whole country (70 to 270 KB), fetched once; a failed fetch can be tried again. */
export function loadNight(ym: string): Promise<NightsDetailPlane> {
  const month = DETAIL.months.find((entry) => entry.ym === ym);
  if (!month) return Promise.reject(new Error(`No detailed lights for ${ym}.`));
  const loading = pending.get(ym) ?? fetchNightsDetail(DETAIL.grid, month, new AbortController().signal, false).catch((error: unknown) => {
    pending.delete(ym);
    throw error;
  });
  pending.set(ym, loading);
  return loading;
}
