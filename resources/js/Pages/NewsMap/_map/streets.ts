import type { LngLat } from '@/Domain/newsMap/types';

/**
 * The streets around a place, read from the map's own tiles, so a story can be
 * drawn on its real ground in any town.
 */

const M_LON = 91_300;
const M_LAT = 111_100;

/** Metres between two points of Syria; exact enough across one town. */
export const metres = (a: LngLat, b: LngLat) => Math.hypot((a[0] - b[0]) * M_LON, (a[1] - b[1]) * M_LAT);
export const shifted = (from: LngLat, east: number, north: number): LngLat => [from[0] + east / M_LON, from[1] + north / M_LAT];

/** What the tiles give for one road, building or water. */
export interface TileFeature {
  properties: Record<string, unknown>;
  geometry: GeoJSON.Geometry;
}

export const linesOf = (geometry: GeoJSON.Geometry): LngLat[][] =>
  geometry.type === 'LineString' ? [geometry.coordinates as LngLat[]] : geometry.type === 'MultiLineString' ? (geometry.coordinates as LngLat[][]) : [];

export const polygonsOf = (geometry: GeoJSON.Geometry): LngLat[][][] =>
  geometry.type === 'Polygon' ? [geometry.coordinates as LngLat[][]] : geometry.type === 'MultiPolygon' ? (geometry.coordinates as LngLat[][][]) : [];

/** 0 a small street, 1 a larger road, 2 a motorway. */
type Size = 0 | 1 | 2;

export interface StreetNet {
  points: LngLat[];
  /** Pieces between two points, nearest to the centre first. */
  pieces: [number, number, Size][];
  /** Metres along the streets from the centre to every point. */
  far: Float64Array;
  /** The point before each one on its way from the centre. */
  before: Int32Array;
  nearest: (point: LngLat) => { index: number; metres: number };
}

const CELL = 11;
const STEP = 22;
const SAME_POINT = 8;

/** Joins the tiles' pieces of road into one net and measures how far every point is from the centre along the streets. */
export function streetNet(features: readonly TileFeature[], center: LngLat, radius: number): StreetNet {
  const points: LngLat[] = [];
  const links: [number, number][][] = [];
  const pieces: [number, number, Size][] = [];
  const grid = new Map<string, number[]>();
  const cellOf = (point: LngLat) => [Math.round(((point[0] - center[0]) * M_LON) / CELL), Math.round(((point[1] - center[1]) * M_LAT) / CELL)];
  const inCell = (x: number, y: number) => grid.get(`${x},${y}`) ?? [];

  const indexOf = (point: LngLat): number => {
    const [x, y] = cellOf(point);
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (const known of inCell(x + i, y + j)) if (metres(points[known], point) < SAME_POINT) return known;
    const index = points.push(point) - 1;
    links.push([]);
    grid.set(`${x},${y}`, [...inCell(x, y), index]);
    return index;
  };

  const seen = new Set<string>();
  for (const feature of features) {
    const kind = String(feature.properties.class);
    if (/rail|path|ferry|transit|track/.test(kind)) continue;
    const size: Size = /minor|service/.test(kind) ? 0 : /motorway|trunk/.test(kind) ? 2 : 1;
    for (const line of linesOf(feature.geometry)) {
      let last: number | null = null;
      for (let i = 1; i < line.length; i++) {
        const [a, b] = [line[i - 1], line[i]];
        if (metres(a, center) > radius && metres(b, center) > radius) {
          last = null;
          continue;
        }
        const parts = Math.max(1, Math.round(metres(a, b) / STEP));
        for (let j = last === null ? 0 : 1; j <= parts; j++) {
          const here = indexOf([a[0] + ((b[0] - a[0]) * j) / parts, a[1] + ((b[1] - a[1]) * j) / parts]);
          if (last !== null && last !== here) {
            const key = last < here ? `${last}-${here}` : `${here}-${last}`;
            if (!seen.has(key)) {
              seen.add(key);
              const length = metres(points[last], points[here]);
              links[last].push([here, length]);
              links[here].push([last, length]);
              pieces.push([last, here, size]);
            }
          }
          last = here;
        }
      }
    }
  }

  const far = new Float64Array(points.length).fill(Infinity);
  const before = new Int32Array(points.length).fill(-1);
  // Start from the best-connected street near the centre, not from a loose end.
  let start = -1;
  let best = Infinity;
  points.forEach((point, i) => {
    const distance = metres(point, center) - (links[i].length > 2 ? 60 : 0);
    if (distance < best) {
      best = distance;
      start = i;
    }
  });
  if (start >= 0) {
    const queue: [number, number][] = [[0, start]];
    far[start] = 0;
    while (queue.length > 0) {
      const [distance, at] = queue.shift()!;
      if (distance > far[at]) continue;
      for (const [next, length] of links[at]) {
        const total = distance + length;
        if (total >= far[next]) continue;
        far[next] = total;
        before[next] = at;
        let place = queue.length;
        while (place && queue[place - 1][0] > total) place--;
        queue.splice(place, 0, [total, next]);
      }
    }
  }

  const nearest = (point: LngLat) => {
    const [x, y] = cellOf(point);
    for (let ring = 0; ring < 16; ring++) {
      let index = -1;
      let least = Infinity;
      for (let i = -ring; i <= ring; i++) {
        for (let j = -ring; j <= ring; j++) {
          if (Math.max(Math.abs(i), Math.abs(j)) !== ring) continue;
          for (const known of inCell(x + i, y + j)) {
            const distance = metres(points[known], point);
            if (distance < least && far[known] < Infinity) {
              least = distance;
              index = known;
            }
          }
        }
      }
      if (index >= 0) return { index, metres: least };
    }
    return { index: -1, metres: 1e9 };
  };

  return { points, pieces: pieces.filter(([a]) => far[a] < Infinity).sort((a, b) => far[a[0]] - far[b[0]]), far, before, nearest };
}

/** The way from a point back to the centre. */
export function wayToCenter(net: StreetNet, from: number): LngLat[] {
  const way: LngLat[] = [];
  for (let at = from; at >= 0 && way.length < 200; at = net.before[at]) way.push(net.points[at]);
  return way;
}
