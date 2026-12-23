import { unzlibSync } from 'fflate';
import manifest from '../../../../data/atlas-nights-sky.json';
import settings from '../../../../data/atlas-nights-sky-settings.json';
import { ATLAS_MAP } from './geometry';

/**
 * The dark-sky estimate, built by `scripts/atlas/build-nights-sky.py` with the
 * Duriscoe et al. 2018 model. The asset holds four uint8 planes over the
 * night-lights overview grid: the glow ratio on a log scale, its class, the
 * source that adds most light, and that source's share in percent. Sources are
 * numbered through the listed cities and then the manifest's unnamed ones (oil
 * fields, small towns). 255 is outside Syria, and "no source" in that plane.
 */
export const NIGHTS_SKY = manifest;
export const SKY_CLASSES = ['sky-pristine', 'sky-dark', 'sky-fair', 'sky-bright', 'sky-city'] as const;
export type SkyClass = typeof SKY_CLASSES[number];
export const SKY_CITIES = settings.cities;
const CUTS = settings.classes.slice(1).map(({ min }) => min);
const OUTSIDE = 255;
/** A source is pointed at only when it adds at least this share of the glow. */
const SOURCE_SHARE_MIN = 15;

export interface SkyPlanes {
  ratio: Uint8Array;
  classes: Uint8Array;
  source: Uint8Array;
  share: Uint8Array;
}

export interface SkyReading {
  offset: number;
  category: SkyClass;
  /** Artificial brightness over the natural sky's, averaged over the whole sky. */
  ratio: number;
  /** The strongest single source; `name` is missing for a light we cannot name. */
  source?: { name?: string; lat: number; lng: number; share: number; km: number; bearing: number };
}

const { cols, rows } = manifest;
const cells = cols * rows;

export function decodeSky(packed: Uint8Array): SkyPlanes {
  const raw = unzlibSync(packed);
  if (raw.length !== cells * 4) throw new Error('Unexpected dark-sky asset size.');
  const plane = (index: number) => raw.subarray(index * cells, (index + 1) * cells);
  return { ratio: plane(0), classes: plane(1), source: plane(2), share: plane(3) };
}

export function skyRatio(code: number) {
  const { min, max, codes } = manifest.ratio;
  return min * (max / min) ** (code / (codes - 1));
}

const { projection, width, height } = ATLAS_MAP;

/** The cell under a drawing point. Border towns fall in cells centred abroad, so the nearest cell within two is used. */
export function skyCellAt(planes: SkyPlanes, x: number, y: number) {
  const u = x * cols / width;
  const v = y * rows / height;
  let best: { offset: number; distance: number } | undefined;
  for (let row = Math.floor(v) - 2; row <= Math.floor(v) + 2; row += 1) {
    for (let col = Math.floor(u) - 2; col <= Math.floor(u) + 2; col += 1) {
      if (col < 0 || row < 0 || col >= cols || row >= rows || planes.classes[row * cols + col] === OUTSIDE) continue;
      const distance = Math.hypot(col + 0.5 - u, row + 0.5 - v);
      if (!best || distance < best.distance) best = { offset: row * cols + col, distance };
    }
  }
  return best?.offset;
}

export function skyCellCentre(offset: number) {
  const x = (offset % cols + 0.5) * width / cols;
  const y = (Math.floor(offset / cols) + 0.5) * height / rows;
  return {
    x, y,
    lng: projection.minLon + x / (projection.kx * projection.scale),
    lat: projection.maxLat - y / projection.scale,
  };
}

/** The next cell inside Syria in one direction, skipping gaps in the outline. */
export function skyStep(planes: SkyPlanes, offset: number, dx: number, dy: number) {
  let col = offset % cols + dx;
  let row = Math.floor(offset / cols) + dy;
  while (col >= 0 && row >= 0 && col < cols && row < rows) {
    if (planes.classes[row * cols + col] !== OUTSIDE) return row * cols + col;
    col += dx;
    row += dy;
  }
  return offset;
}

export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const scale = Math.cos((a.lat + b.lat) / 2 * Math.PI / 180);
  return 111.195 * Math.hypot(a.lat - b.lat, (a.lng - b.lng) * scale);
}

/** Compass bearing in degrees, clockwise from north. */
function bearingTo(from: { lat: number; lng: number }, to: { lat: number; lng: number }) {
  const scale = Math.cos((from.lat + to.lat) / 2 * Math.PI / 180);
  return (Math.atan2((to.lng - from.lng) * scale, to.lat - from.lat) * 180 / Math.PI + 360) % 360;
}

const COMPASS = ['شمالًا', 'باتجاه الشمال الشرقي', 'شرقًا', 'باتجاه الجنوب الشرقي', 'جنوبًا', 'باتجاه الجنوب الغربي', 'غربًا', 'باتجاه الشمال الغربي'];
export function compassAr(bearing: number) {
  return COMPASS[Math.round(bearing / 45) % 8];
}

export function skyReading(planes: SkyPlanes, offset: number, from: { lat: number; lng: number } = skyCellCentre(offset)): SkyReading {
  const share = planes.share[offset];
  const index = planes.source[offset];
  const unnamed = manifest.unnamed_sources[index - manifest.city_count];
  const at: { name?: string; lat: number; lng: number } | undefined = share < SOURCE_SHARE_MIN ? undefined
    : SKY_CITIES[index] ?? (unnamed && { lat: unnamed[0], lng: unnamed[1] });
  return {
    offset,
    category: SKY_CLASSES[planes.classes[offset]],
    ratio: skyRatio(planes.ratio[offset]),
    source: at && { ...at, share, km: distanceKm(from, at), bearing: bearingTo(from, at) },
  };
}

/** Links that name a month or a comparison belong to the lights views. */
const LIGHT_PARAMS = ['series', 'month', 'base', 'view', 'split'];
export function isSkyLink(params: URLSearchParams) {
  return !LIGHT_PARAMS.some((key) => params.has(key));
}

export function parseSkyPoint(value: string | null) {
  const match = /^(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)$/.exec(value ?? '');
  return match ? { lat: Number(match[1]), lng: Number(match[2]) } : undefined;
}

/** The address of the dark-sky view; every other parameter it does not own is kept. */
export function skyUrl(href: string, { gov, point }: { gov?: string; point?: { lat: number; lng: number } }) {
  const url = new URL(href);
  for (const key of [...LIGHT_PARAMS, 'gov', 'at']) url.searchParams.delete(key);
  if (gov) url.searchParams.set('gov', gov);
  if (point) url.searchParams.set('at', `${point.lat.toFixed(2)},${point.lng.toFixed(2)}`);
  return url.href.replace('%2C', ',');
}

const DETAIL = 4;

/**
 * Class of every pixel on a grid `DETAIL` times finer. The log ratio is
 * interpolated between cell centres and then classed, so the bands read as
 * contours. Cells past the border borrow their neighbours' values; the
 * outline clips them.
 */
export function skyBands(planes: SkyPlanes) {
  let source = Float32Array.from(planes.ratio, (code) => code === OUTSIDE ? NaN : code);
  for (let pass = 0; pass < 3; pass += 1) {
    const next = source.slice();
    for (let i = 0; i < cells; i += 1) {
      if (!Number.isNaN(source[i])) continue;
      let sum = 0;
      let count = 0;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const col = i % cols + dx;
          const row = Math.floor(i / cols) + dy;
          const value = col < 0 || row < 0 || col >= cols || row >= rows ? NaN : source[row * cols + col];
          if (Number.isNaN(value)) continue;
          sum += value;
          count += 1;
        }
      }
      if (count) next[i] = sum / count;
    }
    source = next;
  }
  const { min, max, codes } = manifest.ratio;
  const cuts = CUTS.map((cut) => (codes - 1) * Math.log(cut / min) / Math.log(max / min));
  const wide = cols * DETAIL;
  const bands = new Uint8Array(wide * rows * DETAIL).fill(OUTSIDE);
  const at = (col: number, row: number) => source[Math.max(0, Math.min(rows - 1, row)) * cols + Math.max(0, Math.min(cols - 1, col))];
  for (let y = 0; y < rows * DETAIL; y += 1) {
    const v = (y + 0.5) / DETAIL - 0.5;
    const row = Math.floor(v);
    for (let x = 0; x < wide; x += 1) {
      const u = (x + 0.5) / DETAIL - 0.5;
      const col = Math.floor(u);
      const top = at(col, row) * (1 - u + col) + at(col + 1, row) * (u - col);
      const bottom = at(col, row + 1) * (1 - u + col) + at(col + 1, row + 1) * (u - col);
      const value = top * (1 - v + row) + bottom * (v - row);
      if (Number.isNaN(value)) continue;
      let band = 0;
      while (band < cuts.length && value >= cuts[band]) band += 1;
      bands[y * wide + x] = band;
    }
  }
  return { bands, cols: wide, rows: rows * DETAIL };
}

let pending: Promise<SkyPlanes> | undefined;
export function loadSky(): Promise<SkyPlanes> {
  pending ??= fetch(manifest.asset).then(async (response) => {
    if (!response.ok) throw new Error('Dark-sky asset request failed.');
    return decodeSky(new Uint8Array(await response.arrayBuffer()));
  }).catch((error: unknown) => {
    pending = undefined;
    throw error;
  });
  return pending;
}
