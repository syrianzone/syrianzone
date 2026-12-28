import type { LngLat, Story } from '@/Domain/newsMap/types';
import { abroadPlaces, kmBetween } from '@/Domain/newsMap/places';
import { showsWorld } from '@/Domain/newsMap/select';
import { roundedDown } from '@/Domain/newsMap/words';
import { overlaps, type Box, type Core, type Dot, type DotLabel } from './core';
import { ownDot } from './country';
import { OLD_REGIME } from './ground';
import { shapeBounds } from './storyScene';
import { hubsOf, placeCountryNames } from './world';

/**
 * Names on the map. They come from the site's own town list, and each one takes
 * a free spot, so it never lies on a drawing, a button or another name.
 */

interface SceneName {
  name: string;
  size: number;
  box: Box;
  /** A name that follows its place when the map moves. */
  at?: LngLat;
  dx: number;
  dy: number;
  dot: boolean;
  /** An arrow at the edge that points to a town out of view. */
  toward?: number;
}

type Spots = (w: number, h: number) => [number, number][];

/** What the finished drawing covers, in squares of 4 pixels. */
function coveredBy(core: Core): (box: Box) => boolean {
  const { canvas, g, width, height } = core;
  const scale = canvas.width / width;
  const { data } = g.getImageData(0, 0, canvas.width, canvas.height);
  const CELL = 4;
  const columns = Math.ceil(width / CELL);
  const rows = Math.ceil(height / CELL);
  const covered = new Uint8Array(columns * rows);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      for (let corner = 0; corner < 4 && !covered[y * columns + x]; corner++) {
        const px = Math.min(canvas.width - 1, Math.round((x * CELL + (corner & 1) * 2 + 1) * scale));
        const py = Math.min(canvas.height - 1, Math.round((y * CELL + (corner >> 1) * 2 + 1) * scale));
        if (data[(py * canvas.width + px) * 4 + 3] > 70) covered[y * columns + x] = 1;
      }
    }
  }
  return (box) => {
    for (let y = Math.max(0, Math.floor((box.y - box.h) / CELL)); y <= Math.min(rows - 1, Math.floor((box.y + box.h) / CELL)); y++) {
      for (let x = Math.max(0, Math.floor((box.x - box.w) / CELL)); x <= Math.min(columns - 1, Math.floor((box.x + box.w) / CELL)); x++) {
        if (covered[y * columns + x]) return true;
      }
    }
    return false;
  };
}

/** Rings of spots around a point, the ones above and below it first. */
const around = (from: number, to: number): Spots => (w, h) => {
  const spots: [number, number][] = [];
  for (let r = from; r < to; r += 7) {
    for (let i = 0; i < 12; i++) {
      const angle = -Math.PI / 2 + ((i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI) / 6;
      spots.push([Math.cos(angle) * (r + w * 0.8), Math.sin(angle) * (r + h)]);
    }
  }
  return spots;
};

export interface SceneNames {
  /** Finds the names of an open story their places; `paintBare` draws the finished scene without any name. */
  place: (story: Story, afar: boolean, paintBare: () => void) => void;
  clear: () => void;
  paint: (alpha: number) => void;
  list: () => readonly SceneName[];
}

export function sceneNames(core: Core): SceneNames {
  const { map, g } = core;
  let names: SceneName[] = [];

  const place = (story: Story, afar: boolean, paintBare: () => void) => {
    names = [];
    if (story.reach === 'country') return;
    const { small, width, height, shapes } = core;
    const [large, normal] = small ? [17, 13] : [20, 15];
    const taken = core.overlays();
    paintBare();
    const covered = coveredBy(core);
    const isFree = (box: Box) => box.x - box.w > 6 && box.x + box.w < width - 6 && box.y - box.h > 6 && box.y + box.h < height - 6
      && !covered({ ...box, w: box.w + 3, h: box.h + 3 }) && !taken.some((other) => overlaps(other, box, 5));
    const put = (name: string, at: LngLat, size: number, spots: Spots, dot: boolean): boolean => {
      const { x, y } = core.at(at);
      const w = core.halfWidth(name, size, size === large ? 700 : 500);
      const h = size * 0.62;
      for (const [dx, dy] of spots(w, h)) {
        const box = { x: x + dx, y: y + dy, w, h };
        if (!isFree(box)) continue;
        taken.push(box);
        if (dot) taken.push({ x, y, w: 3, h: 3 });
        names.push({ name, at, dx, dy, size, dot, box });
        return true;
      }
      return false;
    };
    const inView = (at: LngLat) => {
      const { x, y } = core.at(at);
      return x > 0 && x < width && y > 0 && y < height;
    };

    const governorates = story.reach === 'governorate';
    const own: [string, LngLat][] = afar
      ? [...(story.thing === 'gate' ? hubsOf(story).map((hub): [string, LngLat] => [hub.name, hub.at]) : []), ...abroadPlaces(story).map((entry): [string, LngLat] => [entry.name, entry.at])]
      : story.road ? [[story.road.ends[0], story.road.line[0]], [story.road.ends[1], story.road.line[story.road.line.length - 1]]]
        : story.places.map((entry): [string, LngLat] => [entry.name, governorates && entry.governorate && shapes ? shapeBounds(core, entry.governorate).getCenter().toArray() : entry.at]);
    for (const [name, at] of own) if (inView(at)) put(name, at, large, around(6, Math.min(width, height) * 0.42), false);
    if (afar) return;

    const only = governorates ? new Set(story.places.map((entry) => entry.governorate)) : null;
    const bounds = map.getBounds();
    const written = new Set(own.map(([name]) => name));
    let left = only && only.size > 3 ? 0 : small ? 7 : 12;
    for (const town of core.towns) {
      if (!left || (only && town.population < 5000)) break;
      if (written.has(town.name) || OLD_REGIME.test(town.name) || (only && !only.has(town.governorate)) || !bounds.contains(town.at) || !inView(town.at)) continue;
      const { x, y } = core.at(town.at);
      if (!isFree({ x, y, w: 4, h: 4 })) continue;
      if (put(town.name, town.at, normal, (w, h) => [[0, h + 7], [0, -h - 7], [-w - 8, 0], [w + 8, 0]], true)) {
        written.add(town.name);
        left--;
      }
    }
    if (!only && !story.road && names.filter((name) => name.dot).length < 2) addArrows(own[0][1], normal, isFree, taken);
  };

  /** Nothing known in view: arrows at the edge point to the nearest large towns, with the distance. */
  const addArrows = (from: LngLat, size: number, isFree: (box: Box) => boolean, taken: Box[]) => {
    const { width, height } = core;
    const bounds = map.getBounds();
    const turned = (map.getBearing() * Math.PI) / 180;
    const eastKm = Math.cos((from[1] * Math.PI) / 180);
    const candidates = core.towns
      .map((town) => ({ town, km: kmBetween(from, town.at), angle: Math.atan2((town.at[0] - from[0]) * eastKm, town.at[1] - from[1]) - turned }))
      .filter(({ town, km }) => km > 2 && km < 120 && !bounds.contains(town.at) && !OLD_REGIME.test(town.name))
      .sort((a, b) => b.town.population / (b.km + 6) ** 1.6 - a.town.population / (a.km + 6) ** 1.6)
      .slice(0, 14);
    const chosen: number[] = [];
    for (const { town, km, angle } of candidates) {
      if (chosen.length > 1) break;
      if (chosen.some((other) => Math.cos(other - angle) > 0.5)) continue;
      const name = `${town.name} ${Math.round(km)} كم`;
      const w = core.halfWidth(name, size, 500) + 11;
      const h = size * 0.8;
      const [dx, dy] = [Math.sin(angle), -Math.cos(angle)];
      const far = Math.min((width / 2 - w - 12) / Math.abs(dx || 0.01), (height / 2 - h - 14) / Math.abs(dy || 0.01));
      for (let r = far; r > far * 0.55; r -= 8) {
        const box = { x: width / 2 + dx * r, y: height / 2 + dy * r, w, h };
        if (!isFree(box)) continue;
        taken.push(box);
        names.push({ name, size, box, dx: 0, dy: 0, dot: false, toward: angle });
        chosen.push(angle);
        break;
      }
    }
  };

  const paint = (alpha: number) => {
    const { look } = core;
    g.save();
    g.globalAlpha = alpha;
    core.centerWords();
    for (const name of names) {
      if (name.toward !== undefined) {
        core.word(name.name, name.box.x - 10, name.box.y, name.size, 500, look.dim);
        g.save();
        g.translate(name.box.x + name.box.w - 8, name.box.y);
        g.rotate(name.toward);
        g.strokeStyle = `rgb(${look.gold})`;
        g.lineWidth = 2;
        g.lineCap = 'round';
        g.lineJoin = 'round';
        g.beginPath();
        g.moveTo(0, 6);
        g.lineTo(0, -6);
        g.moveTo(-4, -2);
        g.lineTo(0, -6);
        g.lineTo(4, -2);
        g.stroke();
        g.restore();
        continue;
      }
      const { x, y } = core.at(name.at!);
      if (name.dot) {
        g.fillStyle = look.dot;
        g.beginPath();
        g.arc(x, y, 2.6, 0, 7);
        g.fill();
      }
      core.word(name.name, x + name.dx, y + name.dy, name.size, name.dot ? 500 : 700, name.dot ? look.dim : look.text);
    }
    g.restore();
  };

  return { place, paint, clear: () => { names = []; }, list: () => names };
}

const sumOf = (dot: Dot) => dot.stories.reduce((sum, story) => sum + (story.total?.count ?? 0), 0);

/** On a map with room for them, every dot says its name; around a town, so do the large towns near it. */
export function placeDotNames(core: Core) {
  core.dotLabels = [];
  const { view } = core.scene;
  const { where } = view;
  const town = where.kind === 'town' ? where : null;
  const world = showsWorld(view);
  const roomy = where.kind === 'governorate' || (town && core.dots.length <= 80) || view.total !== null || core.dots.length <= 16 || core.map.getZoom() > 9.4 || world;
  if (!core.shapes || !roomy) return;
  const { width, height, small, dots } = core;
  const size = small ? 12 : 14;
  const taken: Box[] = [...core.labels, ...core.overlays()];
  if (!core.picturing) taken.push({ x: width / 2, y: height - 46, w: width / 2, h: 50 });
  const touchesDot = (box: Box, room: number, except?: Dot) => dots.some((dot) => dot !== except && Math.abs(dot.x - box.x) < box.w + dot.r + room && Math.abs(dot.y - box.y) < box.h + dot.r + room);

  const own = ownDot(core);
  if (town && !own) {
    const { x, y } = core.at(town.at);
    const w = core.halfWidth(town.name, size + 3, 700);
    const h = (size + 3) * 0.62;
    for (const dy of [-h - 13, h + 13, -h - 26, h + 26]) {
      const box = { x, y: y + dy, w, h };
      if (touchesDot(box, 2)) continue;
      taken.push(box);
      core.dotLabels.push({ name: town.name, text: town.name, own: true, box, size: size + 3 });
      break;
    }
  }
  const order = [...dots].sort((a, b) => Number(b === own) - Number(a === own) || (view.total ? sumOf(b) - sumOf(a) : b.stories.length - a.stories.length));
  for (const dot of order) {
    const text = view.total ? `${dot.name} ${roundedDown(sumOf(dot))}` : dot.name;
    const w = core.halfWidth(text, size, dot === own ? 700 : 500);
    const h = size * 0.62;
    const [up, side] = dot === own ? [8, 9] : [4, 5];
    for (const [dx, dy] of [[0, dot.r + h + up], [0, -dot.r - h - up], [-w - dot.r - side, 0], [w + dot.r + side, 0]]) {
      const box = { x: dot.x + dx, y: dot.y + dy, w, h };
      if (box.x - w < 6 || box.x + w > width - 6 || box.y - h < 6 || taken.some((other) => overlaps(other, box, 3)) || touchesDot(box, 2)) continue;
      taken.push(box);
      core.dotLabels.push({ dot, name: dot.name, text, own: dot === own, box, size });
      break;
    }
  }
  if (town) addNeighbours(core, town.at, size, taken);
  if (world) placeCountryNames(core, taken, size);
}

/** The large towns around the chosen one, small and quiet, so the empty ground has names. */
function addNeighbours(core: Core, center: LngLat, size: number, taken: Box[]) {
  let left = core.small ? 6 : 12;
  for (const town of core.towns) {
    if (!left) break;
    const km = kmBetween(center, town.at);
    if (km < 3 || km > 60 || OLD_REGIME.test(town.name) || core.dots.some((dot) => dot.name === town.name)) continue;
    const { x, y } = core.at(town.at);
    const w = core.halfWidth(town.name, size, 500);
    const h = size * 0.62;
    const point = { x, y, w: 3, h: 3 };
    for (const dy of [h + 6, -h - 6]) {
      const box = { x, y: y + dy, w, h };
      if (box.x - w < 6 || box.x + w > core.width - 6 || box.y - h < 6 || box.y > core.height - core.bar(100)) continue;
      if (taken.some((other) => overlaps(other, box, 4) || overlaps(other, point, 3))) continue;
      if (core.dots.some((dot) => Math.abs(dot.x - x) < w + dot.r + 3 && Math.abs(dot.y - box.y) < h + dot.r + 3)) continue;
      taken.push(box, point);
      const label: DotLabel = { name: town.name, text: town.name, quiet: { x, y }, box, size };
      core.dotLabels.push(label);
      left--;
      break;
    }
  }
}
