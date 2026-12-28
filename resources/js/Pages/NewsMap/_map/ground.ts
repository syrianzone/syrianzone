import type maplibregl from 'maplibre-gl';
import type { LngLat } from '@/Domain/newsMap/types';
import { overlaps, type Box, type Core } from './core';
import { linesOf, type TileFeature } from './streets';

/**
 * The ground up close. Far out the map stays quiet behind the news. Closer in it
 * becomes a real map: parks, fields, quarters, buildings, and names.
 */

type Expression = maplibregl.ExpressionSpecification;

const byZoom = (far: unknown, near: unknown, from = 9, to = 12) => ['interpolate', ['linear'], ['zoom'], from, far, to, near] as unknown as Expression;
const byClass = (colors: Record<string, string>, rest: string) => ['match', ['get', 'class'], ...Object.entries(colors).flat(), rest];

const USES: Record<string, string> = {
  school: 'learn', college: 'learn', university: 'learn', library: 'learn', hospital: 'health', cemetery: 'grave', stadium: 'play', pitch: 'play', track: 'play', playground: 'play',
  industrial: 'industry', commercial: 'trade', retail: 'trade',
};
const ROAD = /_mot_|_trunk_|_pri_|_sec_|_minor_|_service_|_path/;

/** Puts the stage's colours on the basemap's own layers. Barracks are never marked out. */
export function paintGround(map: maplibregl.Map, look: Core['look']) {
  const paint = (layer: string, property: string, value: unknown) => {
    if (map.getLayer(layer)) map.setPaintProperty(layer, property as never, value as never);
  };
  const pair = (layer: string, property: string, [far, near]: string[]) => paint(layer, property, byZoom(far, near));

  for (const { id, type } of map.getStyle().layers) {
    if (type === 'symbol' || id === 'building' || id === 'building-top') {
      map.setLayoutProperty(id, 'visibility', 'none');
      continue;
    }
    const kind = ROAD.exec(id)?.[0].replace(/_/g, '');
    if (!kind) continue;
    const thin = look.thin[kind];
    if (!id.includes('case')) paint(id, 'line-color', byZoom(look.road, look.roads[kind]));
    else if (thin) paint(id, 'line-color', ['step', ['zoom'], thin, kind === 'sec' ? 13 : 15, look.casing[1]]);
    else pair(id, 'line-color', look.casing);
  }
  pair('background', 'background-color', look.land);
  if (map.getLayer('landcover')) map.setFilter('landcover', null);
  paint('landcover', 'fill-color', byZoom(look.cover, byClass(look.covers, look.land[1])));
  for (const id of ['park_national_park', 'park_nature_reserve']) pair(id, 'fill-color', look.reserve);
  pair('landuse_residential', 'fill-color', look.built);
  paint('landuse_residential', 'fill-opacity', 1);
  if (map.getLayer('landuse')) map.setFilter('landuse', ['!', ['in', ['get', 'class'], ['literal', ['residential', 'military']]]]);
  paint('landuse', 'fill-color', byZoom(look.use, byClass(Object.fromEntries(Object.entries(USES).map(([use, group]) => [use, look.uses[group]])), look.built[1])));
  pair('water', 'fill-color', look.water);
  pair('waterway', 'line-color', look.stream);
  for (const id of ['aeroway-runway', 'aeroway-taxiway']) paint(id, 'line-color', look.air);
  for (const id of ['rail', 'tunnel_rail']) paint(id, 'line-color', look.rail);
  for (const id of ['rail_dash', 'tunnel_rail_dash']) paint(id, 'line-color', look.land[1]);
  for (const id of ['boundary_county', 'boundary_state', 'boundary_country_outline']) paint(id, 'line-color', look.border[0]);
  for (const id of ['boundary_country_inner', 'syria_border']) paint(id, 'line-color', look.border[1]);
  if (!map.getLayer('raised')) {
    map.addLayer({
      id: 'raised', type: 'fill-extrusion', source: 'carto', 'source-layer': 'building', minzoom: 13,
      paint: { 'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 6], 'fill-extrusion-opacity': 0.9 },
    }, map.getLayer('waterway_label') ? 'waterway_label' : undefined);
  }
  paint('raised', 'fill-extrusion-color', byZoom(look.raised[0], look.raised[1], 13, 16));
}

/** Syria itself, a little lighter than what lies around it, until the ground shows. */
export function paintSyria(map: maplibregl.Map, provinces: GeoJSON.FeatureCollection | null, look: Core['look']) {
  if (!provinces) return;
  if (!map.getSource('inside')) map.addSource('inside', { type: 'geojson', data: provinces });
  if (!map.getLayer('inside')) {
    map.addLayer({ id: 'inside', type: 'fill', source: 'inside', paint: { 'fill-antialias': false, 'fill-opacity': byZoom(1, 0) } }, map.getLayer('waterway') ? 'waterway' : undefined);
  }
  map.setPaintProperty('inside', 'fill-color', look.inside);
}

/* ---------- names of the ground ---------- */

/** Old-regime names still sit in the open map data; a name that carries one of these words is not written. */
export const OLD_REGIME = /[أا]سد(?!ي)|باسل|حافظ ال|بشار|البعث|تشرين|[آأا]ذار|نيسان|الثورة|التصحيحي|[أا]رسوزي|طلائع|الشبيبة|الجيش|[أا]من |مخابرات|عسكري|شرطة|الجمهوري(?!ة)|ضباط|الحربي|الشهيد (?!يوسف)|سجن/;

/** An Arabic name fit to write on the map, or nothing. */
export function writable(name: unknown): string {
  const text = String(name ?? '').normalize('NFC').replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\u064b-\u0652\u0640]/g, '').trim();
  return /^[\u0621-\u064a][\u0621-\u064a\s\-–]{2,29}$/.test(text) && !OLD_REGIME.test(text) ? text : '';
}

const stem = (name: string) => name.replace(/^(حي|شارع|طريق) /, '');
/** The open map now and then files a shop under a hospital or a park; a shop is never named beside the news. */
const SHOP = /^(مطعم|كافيه|كافي|كوفي|مقهى|محل|محلات|سوبر|ميني|بقالية|مول|فندق|صالون|حلاق|معرض|شركة|مكتب|مغسلة|كازية|صالة|استراحة)(\s|$)/;
const LANDMARKS: Record<string, string[]> = { hospital: ['hospital'], college: ['university'], stadium: ['soccer', 'stadium'], castle: ['castle'], museum: ['museum'], railway: ['station'], park: ['park'] };
const ROAD_RANK: Record<string, number> = { motorway: 0, trunk: 0, primary: 1, secondary: 2, tertiary: 3, minor: 4 };

interface GroundName {
  name: string;
  size: number;
  weight: number;
  color: string;
  w: number;
  h: number;
  /** A landmark has a small dot over its name. */
  landmark?: boolean;
  at?: LngLat;
  /** A river's or street's name lies along it. */
  line?: [LngLat, LngLat];
}

export interface GroundNames {
  /** Reads everything near that has a name, most important first. */
  read: (closeUp: boolean) => void;
  paint: (taken: Box[], written: ReadonlySet<string>, alpha: number) => void;
}

export function groundNames(core: Core): GroundNames {
  const { map, g } = core;
  let names: GroundName[] = [];

  const read = (closeUp: boolean) => {
    names = [];
    const zoom = map.getZoom();
    if (zoom < 9) return;
    const bounds = map.getBounds();
    const tiles = (sourceLayer: string) => map.querySourceFeatures('carto', { sourceLayer }) as unknown as TileFeature[];
    const { look, small } = core;
    const seen = new Set<string>();
    const add = (name: string, entry: Omit<GroundName, 'name' | 'w' | 'h' | 'weight'> & { weight?: number }) => {
      const key = stem(name) + (entry.line ? '~' : '');
      if (!name || seen.has(key) || (entry.at && !bounds.contains(entry.at))) return;
      seen.add(key);
      const weight = entry.weight ?? 500;
      names.push({ ...entry, name, weight, w: core.halfWidth(name, entry.size, weight), h: entry.size * 0.62 });
    };

    if (!closeUp && zoom < 13.6) {
      const least = zoom < 10 ? 9000 : zoom < 11 ? 2500 : zoom < 12 ? 500 : 0;
      let count = 0;
      for (const town of core.towns) {
        if (town.population < least || count > 70) break;
        if (!bounds.contains(town.at) || !writable(town.name)) continue;
        const large = town.population > 15e3;
        const [first, second, third] = small ? [16, 14, 12] : [19, 16, 14];
        add(town.name, { at: town.at, size: town.population > 1e5 ? first : large ? second : third, weight: large ? 700 : 500, color: large ? look.city : look.town });
        count++;
      }
    }
    const point = (feature: TileFeature) => (feature.geometry as GeoJSON.Point).coordinates as LngLat;
    if (zoom >= 12) {
      for (const feature of tiles('place')) {
        const kind = String(feature.properties.class);
        if (zoom < (kind === 'suburb' ? 12 : 13.4) || !/suburb|quarter|neighbourhood/.test(kind)) continue;
        add(writable(feature.properties['name:ar'] ?? feature.properties.name), { at: point(feature), size: small ? 13 : 15, weight: 600, color: look.quarter });
      }
    }
    if (zoom >= 13.4) {
      for (const feature of tiles('poi')) {
        const kind = String(feature.properties.class);
        if (!LANDMARKS[kind]?.includes(String(feature.properties.subclass)) || (kind === 'park' && zoom < 14.4)) continue;
        const name = writable(feature.properties.name);
        if (!SHOP.test(name)) add(name, { at: point(feature), size: small ? 12 : 13, landmark: true, color: kind === 'park' ? look.park : kind === 'hospital' ? look.health : look.mark });
      }
    }
    readLines(core, zoom, tiles, add);
  };

  /** Where a name lies now: one box, or a row of small ones along a sloping street. */
  const lie = (name: GroundName): { x: number; y: number; angle: number; boxes: Box[] } => {
    if (name.at) {
      const { x, y } = core.at(name.at);
      return { x, y: y + (name.landmark ? 13 : 0), angle: 0, boxes: [{ x, y: y + (name.landmark ? 6 : 0), w: name.w, h: name.h + (name.landmark ? 8 : 0) }] };
    }
    const [a, b] = name.line!.map((end) => core.at(end));
    const [x, y] = [(a.x + b.x) / 2, (a.y + b.y) / 2];
    let angle = Math.atan2(b.y - a.y, b.x - a.x);
    if (angle > Math.PI / 2) angle -= Math.PI;
    if (angle <= -Math.PI / 2) angle += Math.PI;
    const count = Math.max(1, Math.ceil(name.w / name.h));
    const boxes = Array.from({ length: count }, (_, i) => {
      const along = (((i + 0.5) / count) * 2 - 1) * (name.w - name.h * 0.5);
      return { x: x + Math.cos(angle) * along, y: y + Math.sin(angle) * along, w: name.h, h: name.h };
    });
    return { x, y, angle, boxes };
  };

  const paint = (taken: Box[], written: ReadonlySet<string>, alpha: number) => {
    if (names.length === 0) return;
    const used = new Set([...written].map(stem));
    const { width, height, small } = core;
    let left = small ? 14 : 34;
    g.save();
    core.centerWords();
    g.globalAlpha = alpha;
    for (const name of names) {
      if (!left) break;
      if (used.has(stem(name.name))) continue;
      const { x, y, angle, boxes } = lie(name);
      if (boxes.some((box) => box.x - box.w < 6 || box.x + box.w > width - 6 || box.y - box.h < 6 || box.y + box.h > height - 6 || taken.some((other) => overlaps(other, box, name.line ? 3 : 6)))) continue;
      taken.push(...boxes);
      left--;
      g.save();
      g.translate(x, y);
      if (angle) g.rotate(angle);
      if (name.landmark) {
        g.fillStyle = name.color;
        g.beginPath();
        g.arc(0, -15, 3, 0, 7);
        g.fill();
      }
      core.word(name.name, 0, 0, name.size, name.weight, name.color);
      g.restore();
    }
    g.restore();
  };

  return { read, paint };
}

/** Rivers and streets carry their name along a straight stretch long enough to hold it. */
function readLines(
  core: Core,
  zoom: number,
  tiles: (layer: string) => TileFeature[],
  add: (name: string, entry: { size: number; color: string; line: [LngLat, LngLat] }) => void,
) {
  const { map, look, width, height } = core;
  const size = core.small ? 12 : 13;
  const found = new Map<string, { line: LngLat[]; rank: number; color: string }[]>();
  const put = (name: string, geometry: GeoJSON.Geometry, rank: number, color: string) => {
    if (name) for (const line of linesOf(geometry)) found.set(name, [...(found.get(name) ?? []), { line, rank, color }]);
  };
  if (zoom >= 9.5) for (const feature of tiles('waterway')) put(writable(feature.properties['name:ar'] ?? feature.properties.name), feature.geometry, 0, look.river);
  if (zoom >= 13) {
    const most = zoom < 14 ? 0 : zoom < 15 ? 2 : zoom < 16 ? 3 : 4;
    for (const feature of tiles('transportation_name')) {
      const rank = ROAD_RANK[String(feature.properties.class)];
      if (rank !== undefined && rank <= most) put(writable(feature.properties.name), feature.geometry, rank + 1, look.street);
    }
  }
  const STEP = 8;
  for (const [name, pieces] of [...found].sort((a, b) => a[1][0].rank - b[1][0].rank)) {
    const needed = core.halfWidth(name, size, 500) * 2 + STEP;
    let best: { off: number; line: [LngLat, LngLat]; color: string } | null = null;
    for (const { line, color } of pieces) {
      const samples: [number, number][] = [];
      line.forEach((corner, i) => {
        const to = core.at(corner);
        const from = samples.at(-1);
        if (!i || !from) {
          samples.push([to.x, to.y]);
          return;
        }
        const parts = Math.min(400, Math.ceil(Math.hypot(to.x - from[0], to.y - from[1]) / STEP));
        for (let j = 1; j <= parts; j++) samples.push([from[0] + ((to.x - from[0]) * j) / parts, from[1] + ((to.y - from[1]) * j) / parts]);
      });
      const reach = Math.ceil(needed / STEP);
      for (let i = 0; i + reach < samples.length; i += 2) {
        const [a, b, half] = [samples[i], samples[i + reach], samples[i + (reach >> 1)]];
        const [x, y] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        if (x < 0 || y < 0 || x > width || y > height) continue;
        if (Math.hypot(a[0] - b[0], a[1] - b[1]) < needed * 0.93 || Math.hypot(half[0] - x, half[1] - y) > 4) continue;
        const off = Math.hypot(x - width / 2, y - height / 2);
        if (!best || off < best.off) best = { off, line: [map.unproject(a).toArray(), map.unproject(b).toArray()], color };
      }
    }
    if (best) add(name, { size, color: best.color, line: best.line });
  }
}
