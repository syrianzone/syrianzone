import { unzlibSync } from 'fflate';
import { ATLAS_MAP, type Box } from './geometry';
import { buildCodeTable, readNightsRamp, type NightsManifest } from './nights';
import { parseHslToken } from '@/Lib/theme';

export interface NightsDetailGrid {
  cols: number;
  rows: number;
  first_lon: number;
  first_lat: number;
  step_lon: number;
  step_lat: number;
  order: 'north-west-row-major';
  mask: string;
  boundary_sha256: string;
}

export interface NightsDetailMonth {
  ym: string;
  asset: string;
  bytes: number;
  sha256: string;
  sources: string[];
}

export interface NightsDetailManifest {
  version: 1;
  product: 'VNP46A3.002';
  overview_sha256: string;
  grid: NightsDetailGrid;
  encoding: 'zlib-uint8-mask-lsb';
  months: NightsDetailMonth[];
}

export interface NightsDetailPlane {
  grid: NightsDetailGrid;
  codes: Uint8Array;
  inside: Uint8Array;
}

const MAX_PACKED = 600 * 1024;
const MAX_SAMPLES = 5_000_000;
const MAX_CANVAS_SIDE = 1440;

export async function decodeNightsDetail(packed: ArrayBuffer, grid: NightsDetailGrid, month: NightsDetailMonth,
  signal?: AbortSignal): Promise<NightsDetailPlane> {
  const { cols, rows } = grid;
  const cells = cols * rows;
  if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols <= 0 || rows <= 0 || cells > MAX_SAMPLES ||
      packed.byteLength !== month.bytes || month.bytes <= 0 || month.bytes > MAX_PACKED) {
    throw new Error('Invalid night lights detail size.');
  }
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', packed));
  signal?.throwIfAborted();
  const hex = Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
  if (hex !== month.sha256) throw new Error('Night lights detail failed its integrity check.');
  const bytes = cells + Math.ceil(cells / 8);
  const decoded = unzlibSync(new Uint8Array(packed), { out: new Uint8Array(bytes + 1) });
  if (decoded.length !== bytes) throw new Error('Invalid decoded night lights detail size.');
  return { grid, codes: decoded.subarray(0, cells), inside: decoded.subarray(cells) };
}

export async function fetchNightsDetail(grid: NightsDetailGrid, month: NightsDetailMonth, signal: AbortSignal, retry: boolean) {
  const path = `/assets/atlas/nights/detail/${month.ym}-${month.sha256}.bin`;
  if (!/^\d{4}-\d{2}$/.test(month.ym) || !/^[a-f0-9]{64}$/.test(month.sha256) || month.asset !== path) {
    throw new Error('Invalid night lights detail asset.');
  }
  const response = await fetch(path, { signal, cache: retry ? 'reload' : 'default' });
  if (!response.ok) throw new Error('Night lights detail request failed.');
  const packed = await response.arrayBuffer();
  signal.throwIfAborted();
  return decodeNightsDetail(packed, grid, month, signal);
}

/** Convert the north-west pixel edge and positive steps to Atlas drawing units. */
export function nightsDetailGeometry(grid: NightsDetailGrid) {
  const { minLon, maxLat, kx, scale } = ATLAS_MAP.projection;
  const west = grid.first_lon - grid.step_lon / 2;
  const north = grid.first_lat - grid.step_lat / 2;
  return {
    x: (west - minLon) * kx * scale,
    y: (maxLat - north) * scale,
    stepX: grid.step_lon * kx * scale,
    stepY: -grid.step_lat * scale,
  };
}

export function nightsDetailCamera(base: Box, zoom: number, x: number, y: number): Box {
  const w = base.w / zoom;
  const h = base.h / zoom;
  return {
    x: Math.max(base.x, Math.min(base.x + base.w - w, x - w / 2)),
    y: Math.max(base.y, Math.min(base.y + base.h - h, y - h / 2)),
    w, h,
  };
}

export function nightsDetailZoomLimit(grid: NightsDetailGrid, overviewScale: number) {
  const { stepX, stepY } = nightsDetailGeometry(grid);
  return Math.max(1, 4 / (Math.max(stepX, stepY) * overviewScale));
}

export function detailCodeAt(plane: NightsDetailPlane, col: number, row: number): number | undefined {
  const { cols, rows } = plane.grid;
  if (col < 0 || col >= cols || row < 0 || row >= rows) return undefined;
  const offset = row * cols + col;
  return plane.inside[offset >> 3] & (1 << (offset & 7)) ? plane.codes[offset] : undefined;
}

/** Sample only the camera's visible window into a bounded canvas. */
export function paintNightsDetail(canvas: HTMLCanvasElement, plane: NightsDetailPlane, crop: Box, scale: number, manifest: NightsManifest) {
  const style = getComputedStyle(canvas);
  const ramp = readNightsRamp(style);
  const stripe = parseHslToken(style.getPropertyValue('--nights-land-line'));
  const context = canvas.getContext('2d');
  if (!ramp || !stripe || !context || !Number.isFinite(scale) || scale <= 0) throw new Error('Night lights detail renderer unavailable.');
  const table = buildCodeTable(ramp, manifest);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const outputScale = Math.min(scale * dpr, MAX_CANVAS_SIDE / Math.max(crop.w, crop.h));
  const width = Math.max(1, Math.round(crop.w * outputScale));
  const height = Math.max(1, Math.round(crop.h * outputScale));
  canvas.width = width;
  canvas.height = height;
  const image = context.createImageData(width, height);
  const { x, y, stepX, stepY } = nightsDetailGeometry(plane.grid);
  const columns = Int32Array.from({ length: width }, (_, col) => Math.floor((crop.x + (col + 0.5) * crop.w / width - x) / stepX));
  const hatchScale = (width / crop.w) / scale;
  for (let row = 0; row < height; row += 1) {
    const sourceRow = Math.floor((crop.y + (row + 0.5) * crop.h / height - y) / stepY);
    for (let col = 0; col < width; col += 1) {
      const code = detailCodeAt(plane, columns[col], sourceRow);
      if (code === undefined) continue;
      const pixel = (row * width + col) * 4;
      if (code === manifest.lut.nodata) {
        if (((row + col) / hatchScale) % 8 < 2) {
          image.data[pixel] = stripe.r;
          image.data[pixel + 1] = stripe.g;
          image.data[pixel + 2] = stripe.b;
          image.data[pixel + 3] = 192;
        }
      } else {
        const color = code * 4;
        image.data[pixel] = table[color];
        image.data[pixel + 1] = table[color + 1];
        image.data[pixel + 2] = table[color + 2];
        image.data[pixel + 3] = table[color + 3];
      }
    }
  }
  context.putImageData(image, 0, 0);
}
