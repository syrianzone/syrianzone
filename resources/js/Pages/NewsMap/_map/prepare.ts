import type maplibregl from 'maplibre-gl';
import type { LngLat, Story } from '@/Domain/newsMap/types';
import { seededRandom } from './core';
import { linesOf, metres, polygonsOf, shifted, streetNet, wayToCenter, type StreetNet, type TileFeature } from './streets';

/**
 * Reads the ground around a place and decides what a story will light up there:
 * 350 homes are 350 lights, on real houses where the map knows them.
 */

export interface Home {
  center: LngLat;
  outline: LngLat[];
  /** The nearest point of the streets, and the metres to it from the centre. */
  street: number;
  far: number;
  /** Homes that stand close share one light, not a blot. */
  light: number;
}

export interface Field {
  center: LngLat;
  far: number;
  reach: number;
  furrows: [LngLat, LngLat][];
}

export interface Ground {
  center: LngLat;
  net: StreetNet;
  homes: Home[];
  /** What is lit: homes, street lamps, pupils on their way, planted trees, fields, or places cleared of rubble. */
  lit: Home[];
  lamps: { center: LngLat; far: number }[];
  walkers: { way: LngLat[]; delay: number }[];
  trees: { center: LngLat; far: number }[];
  fields: Field[];
  cleared: Home[];
  /** How many of the announced things one mark stands for; 0 when the drawing does not count. */
  each: number;
  /** Runways, longest first, and all strips of the airport. */
  runways: [LngLat, LngLat][];
  strips: { runway: boolean; line: LngLat[] }[];
  water: LngLat[][][];
  /** How far the light spreads, in metres along the streets. */
  reach: number;
}

const RADIUS = 2300;
const ROUND = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000, 10000, 20000];
const roundUp = (value: number) => ROUND.find((step) => step >= value) ?? 50000;

const seedOf = (text: string) => [...text].reduce((sum, letter) => (sum * 31 + letter.charCodeAt(0)) % 2147483647, 13);
export const isAirport = (story: Story) => story.places[0]?.name.startsWith('مطار') ?? false;

function mappedHomes(features: readonly TileFeature[], net: StreetNet, center: LngLat): Home[] {
  const homes: Home[] = [];
  const seen = new Set<string>();
  for (const feature of features) {
    for (const [outline] of polygonsOf(feature.geometry)) {
      const middle: LngLat = [outline.reduce((sum, point) => sum + point[0], 0) / outline.length, outline.reduce((sum, point) => sum + point[1], 0) / outline.length];
      if (metres(middle, center) > RADIUS) continue;
      const key = `${Math.round(middle[0] * 9e3)},${Math.round(middle[1] * 1.1e4)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const street = net.nearest(middle);
      if (street.index < 0 || street.metres > 150) continue;
      homes.push({ center: middle, outline, street: street.index, far: net.far[street.index] + street.metres, light: 1 });
    }
  }
  return homes;
}

/** A village the map has no buildings for: small marks along its streets. */
function guessedHomes(net: StreetNet, homes: Home[], random: () => number) {
  for (const [a, b, size] of net.pieces) {
    if (net.far[a] > 1500) break;
    if (size && random() < 0.6) continue;
    const [from, to] = [net.points[a], net.points[b]];
    const length = metres(from, to) || 1;
    const side = random() < 0.5 ? 1 : -1;
    const back = 15 + Math.floor(random() * 3) * 21 + random() * 5;
    const east = ((to[0] - from[0]) * 91_300) / length;
    const north = ((to[1] - from[1]) * 111_100) / length;
    const center = shifted(from, -north * back * side, east * back * side);
    const half = 4 + random() * 2.4;
    if (homes.some((home) => metres(home.center, center) < 17)) continue;
    const corner = (i: number, j: number) => shifted(center, (east * i - north * j) * half, (north * i + east * j) * half);
    homes.push({ center, outline: [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1), corner(-1, -1)], street: a, far: net.far[a] + back, light: 1 });
  }
}

/** Ploughed fields on the open ground around a place, nearest first: straight furrows, clear of homes and streets. */
function openFields(net: StreetNet, homes: readonly Home[], center: LngLat, random: () => number): Field[] {
  const fields: Field[] = [];
  for (const scale of [1, 0.62]) {
    const tries = Array.from({ length: 500 }, () => ({ angle: random() * 6.283, far: 220 + Math.sqrt(random()) * 1050, turn: random() * 3.14, w: (120 + random() * 70) * scale, h: (72 + random() * 36) * scale }))
      .sort((a, b) => a.far - b.far);
    for (const { angle, far, turn, w, h } of tries) {
      if (fields.length >= 8 || (scale < 1 && fields.length >= 5)) break;
      const at = (i: number, j: number) => shifted(center, Math.cos(angle) * far + i * Math.cos(turn) - j * Math.sin(turn), Math.sin(angle) * far + i * Math.sin(turn) + j * Math.cos(turn));
      const middle = at(0, 0);
      const reach = Math.hypot(w, h);
      const crossed = () => [0, -1, 1, -0.5, 0.5, -0.75, 0.75, -0.25, 0.25].some((x) => [0, -1, 1, -0.5, 0.5].some((y) => net.nearest(at(x * w, y * h)).metres < 26));
      if (fields.some((field) => metres(field.center, middle) < (field.reach + reach) * 0.94) || homes.some((home) => metres(home.center, middle) < reach) || crossed()) continue;
      const rows = Math.round((2 * h) / 20);
      fields.push({ center: middle, far, reach, furrows: Array.from({ length: rows + 1 }, (_, k) => [at(-w, -h + (2 * h * k) / rows), at(w, -h + (2 * h * k) / rows)]) });
    }
  }
  return fields.sort((a, b) => a.far - b.far);
}

/** The map cuts a runway at the edges of its tiles; this puts the pieces back into whole strips, longest first. */
function wholeRunways(lines: readonly LngLat[][]): [LngLat, LngLat][] {
  const groups: { angle: number; points: LngLat[] }[] = [];
  for (const line of lines) {
    const ends: [LngLat, LngLat] = [line[0], line[line.length - 1]];
    if (metres(...ends) < 60) continue;
    const angle = Math.atan2((ends[1][1] - ends[0][1]) * 111_100, (ends[1][0] - ends[0][0]) * 91_300);
    const same = groups.find((group) => Math.abs(Math.sin(group.angle - angle)) < 0.02
      && ends.every((end) => Math.abs((end[0] - group.points[0][0]) * 91_300 * Math.sin(group.angle) - (end[1] - group.points[0][1]) * 111_100 * Math.cos(group.angle)) < 40));
    if (same) same.points.push(...ends);
    else groups.push({ angle, points: [...ends] });
  }
  return groups
    .map(({ points }) => {
      let longest: [LngLat, LngLat] = [points[0], points[1]];
      for (const a of points) for (const b of points) if (metres(a, b) > metres(...longest)) longest = [a, b];
      return longest;
    })
    .filter((ends) => metres(...ends) > 900)
    .sort((a, b) => metres(...b) - metres(...a));
}

export function prepareGround(map: maplibregl.Map, story: Story, center: LngLat): Ground {
  const tiles = (sourceLayer: string) => map.querySourceFeatures('carto', { sourceLayer }) as unknown as TileFeature[];
  const net = streetNet(tiles('transportation'), center, RADIUS);
  const random = seededRandom(seedOf(story.link));
  const homes = mappedHomes(tiles('building'), net, center);
  if (homes.length < 60 && net.pieces.length > 0) guessedHomes(net, homes, random);
  homes.sort((a, b) => a.far - b.far);

  const count = story.number?.value ?? 0;
  const unit = story.number?.unit ?? '';
  const ground: Ground = { center, net, homes, lit: [], lamps: [], walkers: [], trees: [], fields: [], cleared: [], each: 0, runways: [], strips: [], water: [], reach: 0 };
  /** How many marks to draw, so that each stands for a round number. */
  const marks = (there: number, most: number) => {
    ground.each = roundUp(count / Math.max(1, Math.min(there, most)));
    return Math.max(1, Math.round(count / ground.each));
  };

  if (count && /people|family|home|sub/.test(unit)) ground.lit = homes.slice(0, marks(homes.length, unit === 'people' ? 500 : 700));
  else if (count && unit === 'lamp') {
    const wanted = marks(700, 700);
    const streets = net.pieces.filter(([a]) => net.far[a] < 2200);
    for (let apart = 38; apart > 9 && ground.lamps.length < wanted; apart -= 7) {
      ground.lamps = [];
      for (const [a] of streets) {
        if (ground.lamps.length >= wanted) break;
        if (!ground.lamps.some((lamp) => metres(lamp.center, net.points[a]) < apart)) ground.lamps.push({ center: net.points[a], far: net.far[a] });
      }
    }
    ground.lamps.sort((a, b) => a.far - b.far);
  } else if (count && unit === 'pupil') {
    const wanted = marks(400, 400);
    const from = homes.filter((home) => home.far > 120 && home.far < 1500);
    for (let i = 0; i < wanted && from.length > 0; i++) ground.walkers.push({ way: wayToCenter(net, from[Math.floor(random() * from.length)].street), delay: random() });
  }

  if (story.thing === 'trees') {
    const wanted = count && unit === 'tree' ? marks(380, 380) : 60;
    if (!count) ground.each = 0;
    for (let planted = 0, tries = 0; planted < wanted && tries < 9000; tries++) {
      const angle = random() * 6.283;
      const far = 160 + Math.sqrt(random()) * 1150;
      const at = shifted(center, Math.cos(angle) * far, Math.sin(angle) * far);
      if (net.nearest(at).metres < 26 || ground.trees.some((tree) => metres(tree.center, at) < 30) || homes.some((home) => metres(home.center, at) < 26)) continue;
      ground.trees.push({ center: at, far });
      planted++;
    }
    ground.trees.sort((a, b) => a.far - b.far);
  }
  if (story.thing === 'farm') ground.fields = openFields(net, homes, center, random);
  if (story.thing === 'bus') {
    const stops = homes.filter((home) => home.far > 300 && home.far < 1500);
    ground.walkers = stops.filter((_, i) => i % Math.ceil(stops.length / 14) === 0).map((home) => ({ way: wayToCenter(net, home.street), delay: random() }));
  }
  if (story.thing === 'rubble' || story.thing === 'mine') ground.cleared = homes.filter((_, i) => i % 3 === 0).slice(0, 60);
  if (isAirport(story)) addAirport(ground, tiles('aeroway'), story.places[0].at);
  if (story.thing === 'river' || story.thing === 'port') {
    ground.water = tiles('water').flatMap((feature) => polygonsOf(feature.geometry)).filter(([ring]) => ring.some((point) => metres(point, center) < 9000));
  }
  for (const home of ground.lit) {
    const close = ground.lit.filter((other) => Math.abs(other.far - home.far) < 200 && metres(other.center, home.center) < 70).length;
    home.light = Math.min(1, 2 / Math.sqrt(close + 3));
  }
  const last = ground.lit.at(-1) ?? ground.lamps.at(-1);
  ground.reach = Math.max(350, last?.far ?? (story.thing === 'road' ? 800 : 850));
  return ground;
}

/** An airport lights its own runways, never another field's in the same view. */
function addAirport(ground: Ground, features: readonly TileFeature[], airport: LngLat) {
  const strips: Ground['strips'] = [];
  const seen = new Set<string>();
  for (const feature of features) {
    const kind = String(feature.properties.class);
    if (!/runway|taxiway/.test(kind)) continue;
    for (const line of linesOf(feature.geometry)) {
      const key = `${line[0].map((value) => value.toFixed(4)).join()}|${line.length}`;
      if (seen.has(key)) continue;
      seen.add(key);
      strips.push({ runway: kind === 'runway', line });
    }
  }
  const middle = (strip: { line: LngLat[] }) => strip.line[strip.line.length >> 1];
  const hub = strips.filter((strip) => strip.runway).map(middle).sort((a, b) => metres(a, airport) - metres(b, airport))[0];
  if (!hub) return;
  ground.strips = strips.filter((strip) => metres(middle(strip), hub) < 5000);
  ground.runways = wholeRunways(ground.strips.filter((strip) => strip.runway).map((strip) => strip.line));
}
