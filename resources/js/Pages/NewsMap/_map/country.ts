import type { LngLat, Mark, Story } from '@/Domain/newsMap/types';
import { GOVERNORATES_BY_ID } from '@/Domain/geography/governorates';
import { kmBetween } from '@/Domain/newsMap/places';
import { inEachGovernorate, showsWorld, type Spot } from '@/Domain/newsMap/select';
import { stageAt } from '@/Domain/newsMap/story';
import { endOf, startOf, THREE_MONTHS } from '@/Domain/newsMap/time';
import { FONT_FAMILY, type Core, type Dot, type GovernorateLabel } from './core';
import { shapeBounds } from './storyScene';

/** The country with its dots: where each one lies, the governorates' names, and the drawing of a moment. */

/** With more places than this each is a small light where it really is, without a rim of its own. */
const CROWD = 230;
/** With few places every dot has room to show what the news is about. */
const FEW = 16;

export const isCrowded = (core: Core) => core.dots.length > CROWD && core.scene.view.where.kind !== 'governorate';
const hasIcons = (core: Core) => core.dots.length <= FEW;
export const lightSize = (core: Core, count: number) => Math.min(core.small ? 4.4 : 6.4, (core.small ? 1.1 : 1.5) + 0.62 * Math.sqrt(count));

const governorateOf = (core: Core) => (core.scene.view.where.kind === 'governorate' ? core.scene.view.where.id : null);

export function setDots(core: Core, spots: readonly Spot[]) {
  core.dots = spots.map((spot) => ({ ...spot, x: 0, y: 0, r: 0 }));
  core.hover = null;
}

/** Pushes the dots apart until none touches another. */
export function placeDots(core: Core) {
  const crowded = isCrowded(core);
  const icons = hasIcons(core);
  const scale = core.small ? (governorateOf(core) ? 0.72 : 0.6) : 1;
  const world = showsWorld(core.scene.view);
  for (const dot of core.dots) {
    const { x, y } = core.at(dot.at);
    dot.r = crowded ? lightSize(core, dot.stories.length) : icons ? (core.small ? 11 : 14) : (3 + 1.75 * Math.sqrt(dot.stories.length)) * scale;
    // What lies beyond the frame of the world stands at its edge.
    dot.x = world ? Math.max(dot.r + 8, Math.min(core.width - dot.r - 8, x)) : x;
    dot.y = world ? Math.max(dot.r + 8, Math.min(core.height - dot.r - 112, y)) : y;
  }
  for (let round = 0; round < 160 && !crowded; round++) {
    let touched = false;
    for (let i = 0; i < core.dots.length; i++) {
      for (let j = i + 1; j < core.dots.length; j++) {
        const [a, b] = [core.dots[i], core.dots[j]];
        const [dx, dy] = [b.x - a.x, b.y - a.y];
        const least = a.r + b.r + 1.6;
        const distance = Math.hypot(dx, dy);
        if (distance >= least) continue;
        touched = true;
        const [ux, uy] = distance ? [dx, dy] : [1, 0];
        const push = (least - distance) / 2 / (distance || 1);
        a.x -= ux * push;
        a.y -= uy * push;
        b.x += ux * push;
        b.y += uy * push;
      }
    }
    if (!touched) break;
  }
}

/* ---------- the governorates' names ---------- */

/** The hardest to place, last one first. */
const HARDEST = ['sweida', 'raqqa', 'deir-ez-zor', 'hama', 'damascus'];
const COLUMN = ['idlib', 'latakia', 'tartus', 'damascus', 'quneitra', 'daraa'];
/** So small that their name may stand close outside them. */
const TINY = ['damascus', 'quneitra'];

type ScreenRing = { x: number; y: number }[];

function isInside(rings: readonly ScreenRing[], x: number, y: number): boolean {
  return rings.some((ring) => {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      if (ring[i].y > y !== ring[j].y > y && x < ((ring[j].x - ring[i].x) * (y - ring[i].y)) / (ring[j].y - ring[i].y) + ring[i].x) inside = !inside;
    }
    return inside;
  });
}

const countIn = (core: Core, id: string, told: (story: Story) => boolean = () => true) =>
  core.scene.stories.filter((story) => inEachGovernorate(story) && story.places.some((place) => place.governorate === id) && told(story)).length;

/** Finds each governorate's name a free spot between the dots. */
export function placeGovernorateNames(core: Core) {
  core.labels = [];
  const { shapes, g, small, width, height } = core;
  const only = governorateOf(core);
  if (!shapes || core.scene.view.where.kind === 'town' || showsWorld(core.scene.view) || core.map.getZoom() > 9.4) return;
  const size = small ? 14 : 17;
  if (small && !only) placeColumn(core);
  g.font = `600 ${size}px ${FONT_FAMILY}`;
  const rings = new Map(Object.keys(shapes).map((id) => [id, shapes[id].map((ring) => ring.map((point) => core.at(point)))]));
  const order = Object.keys(shapes).filter((id) => !only || id === only).sort((a, b) => HARDEST.indexOf(b) - HARDEST.indexOf(a));

  for (const id of order) {
    if (core.labels.some((label) => label.id === id)) continue;
    const center = core.at(shapeBounds(core, id).getCenter().toArray());
    const w = (g.measureText(GOVERNORATES_BY_ID[id].nameAr).width + 10 + g.measureText(String(countIn(core, id))).width + 9) / 2;
    const h = size * 0.86;
    const outside = (x: number, y: number) => x - w < 8 || x + w > width - 8 || y - h < 8 || y + h > height - core.bar(small ? 92 : 96);
    let found: GovernorateLabel | null = null;
    for (const away of small ? [false, true] : [true]) {
      for (let r = 0; r < (away ? 150 : 70) && !found; r += 5) {
        for (let angle = 0; angle < 6.28; angle += r ? Math.max(0.12, 6 / r) : 7) {
          const x = center.x + Math.cos(angle) * r * 1.15;
          const y = center.y + Math.sin(angle) * r;
          if (outside(x, y)) continue;
          const out = !isInside(rings.get(id)!, x, y);
          if (out && (!away || r < (TINY.includes(id) ? 0 : 36))) continue;
          if (core.dots.some((dot) => Math.abs(dot.x - x) < w + dot.r + 2 && Math.abs(dot.y - y) < h + dot.r + 2)) continue;
          if (core.labels.some((label) => Math.abs(label.x - x) < w + label.w + 8 && Math.abs(label.y - y) < h + label.h + 4)) continue;
          if (out && order.some((other) => other !== id && [-w, 0, w].some((dx) => isInside(rings.get(other)!, x + dx, y)))) continue;
          found = { id, x, y, w, h, size, away: out, center };
          break;
        }
      }
    }
    found ??= isCrowded(core) ? quietSpot(core, id, center, w, h, size, rings.get(id)!, outside) : null;
    if (found) core.labels.push(found);
  }
}

/** Among hundreds of lights a name takes the quietest spot of its governorate. */
function quietSpot(core: Core, id: string, center: { x: number; y: number }, w: number, h: number, size: number, rings: ScreenRing[], outside: (x: number, y: number) => boolean) {
  let best: GovernorateLabel | null = null;
  let least = Infinity;
  for (let r = 0; r < 80; r += 6) {
    for (let angle = 0; angle < 6.28; angle += r ? 6 / r : 7) {
      const x = center.x + Math.cos(angle) * r * 1.2;
      const y = center.y + Math.sin(angle) * r;
      if (!isInside(rings, x, y) || outside(x, y) || core.labels.some((label) => Math.abs(label.x - x) < w + label.w + 6 && Math.abs(label.y - y) < h + label.h + 3)) continue;
      const covered = core.dots.filter((dot) => Math.abs(dot.x - x) < w + 2 && Math.abs(dot.y - y) < h + 2).reduce((sum, dot) => sum + dot.r, r * 0.02);
      if (covered >= least) continue;
      least = covered;
      best = { id, x, y, w, h, size, away: false, center };
    }
  }
  return best;
}

/** On a phone the west is full of dots, so its names stand in a column over the sea, each tied to its place. */
function placeColumn(core: Core) {
  const { g } = core;
  const size = core.width < 380 ? 12 : 13;
  const h = size * 0.86;
  g.font = `600 ${size}px ${FONT_FAMILY}`;
  const column = COLUMN.map((id): GovernorateLabel => {
    const center = core.at(shapeBounds(core, id).getCenter().toArray());
    const w = (g.measureText(GOVERNORATES_BY_ID[id].nameAr).width + 10 + g.measureText(String(countIn(core, id))).width + 9) / 2;
    return { id, x: 0, y: center.y, w, h, size, away: true, center };
  });
  for (let round = 0; round < 60; round++) {
    for (let i = 1; i < column.length; i++) {
      const missing = h * 2 + 5 - (column[i].y - column[i - 1].y);
      if (missing <= 0) continue;
      column[i - 1].y -= missing / 2;
      column[i].y += missing / 2;
    }
  }
  for (const label of column) {
    let edge = core.width;
    for (const dot of core.dots) if (Math.abs(dot.y - label.y) < dot.r + h + 2) edge = Math.min(edge, dot.x - dot.r);
    for (const ring of core.shapes![label.id]) {
      for (const point of ring) {
        const { x, y } = core.at(point);
        if (Math.abs(y - label.y) < h) edge = Math.min(edge, x);
      }
    }
    label.x = Math.max(label.w + 3, Math.min(edge, label.center.x) - 8 - label.w);
    core.labels.push(label);
  }
}

/* ---------- the drawing ---------- */

/** How a story stands at the shown moment, and how long ago it came there: about one second for each part of the period. */
export interface Telling {
  mark: (story: Story) => Mark | null;
  age: (story: Story) => number;
  atRest: boolean;
}

const seconds = (span: number) => (span === 1 ? 12 : span === 7 ? 20 : span === THREE_MONTHS ? 42 : 48);

export function tellingOf(core: Core): Telling {
  const { view, reading, moment } = core.scene;
  const from = startOf(view.period, reading);
  const atRest = moment >= endOf(view.period, reading);
  const pace = seconds(view.period.span) / view.period.span;
  const steps = new Map(core.scene.stories.map((story) => [story, stageAt(story, moment, from)]));
  return {
    mark: (story) => steps.get(story)?.mark ?? null,
    age: (story) => {
      const step = steps.get(story);
      return step ? (moment - step.at) * pace + (atRest ? 9 : 0) : -1;
    },
    atRest,
  };
}

const lineCache = new WeakMap<Story, LngLat[]>();

/** A long road has thousands of corners; from afar a hundred are enough. */
function thinned(story: Story): LngLat[] {
  let line = lineCache.get(story);
  if (!line) {
    const all = story.road!.line;
    const each = Math.max(1, Math.floor(all.length / 110));
    line = all.filter((_, i) => i % each === 0 || i === all.length - 1);
    lineCache.set(story, line);
  }
  return line;
}

/** The dot of the chosen town itself, when it has news of its own. */
export function ownDot(core: Core): Dot | null {
  const { where } = core.scene.view;
  return (where.kind === 'town' && core.dots.find((dot) => dot.name === where.name && kmBetween(dot.at, where.at) < 4)) || null;
}

/** A chosen town without news of its own is still a point on the map. */
function paintTown(core: Core) {
  const { g, look } = core;
  const { where } = core.scene.view;
  if (where.kind !== 'town' || ownDot(core)) return;
  const { x, y } = core.at(where.at);
  g.fillStyle = look.text;
  g.beginPath();
  g.arc(x, y, 4.5, 0, 7);
  g.fill();
}

export function paintCountry(core: Core, paintFlights: (telling: Telling) => void) {
  const { g, look, shapes, scene, dots } = core;
  const { view, stories } = scene;
  const { where, period } = view;
  const telling = tellingOf(core);
  const only = governorateOf(core);

  if (shapes) {
    // Over the whole two years every governorate has news; then the colour would say nothing.
    const fresh = telling.atRest && period.span >= scene.reading.days ? new Map<string, Fresh>() : freshGovernorates(core, telling);
    const zoom = Math.max(0, Math.min(1, (11 - core.map.getZoom()) / 1.6));
    for (const id of Object.keys(shapes)) {
      core.traceShape(id);
      if (only && id !== only) {
        g.fillStyle = look.veil;
        g.fill();
        continue;
      }
      const news = where.kind === 'town' && id !== where.governorate ? undefined : fresh.get(id);
      if (news) {
        g.fillStyle = `rgba(${news.tone},${look.fresh * news.strength * zoom})`;
        g.fill();
      }
      const lit = news && look.ring;
      g.strokeStyle = lit ? `rgba(${news.tone},${0.9 * news.strength})` : `rgba(${look.edge},.42)`;
      g.lineWidth = lit ? 1.8 : 1;
      g.stroke();
    }
  }

  for (const story of stories) {
    const mark = telling.mark(story);
    if (!story.road || !mark) continue;
    const tone = core.tone(mark);
    g.beginPath();
    core.trace(thinned(story));
    g.lineJoin = 'round';
    g.setLineDash(mark === 'open' ? [] : [5, 4]);
    if (mark === 'open') {
      g.strokeStyle = `rgba(${tone},.2)`;
      g.lineWidth = 8;
      g.stroke();
    }
    g.strokeStyle = `rgba(${tone},.95)`;
    g.lineWidth = 2.2;
    g.stroke();
    g.setLineDash([]);
  }

  paintTown(core);
  paintFlights(telling);
  if (isCrowded(core)) paintLights(core, telling);
  else for (const dot of dots) paintDot(core, dot, telling);
  paintNames(core, telling);
}

interface Fresh {
  strength: number;
  tone: string;
}

/** A governorate the news names without a place in it takes a breath of the news' colour. */
function freshGovernorates(core: Core, telling: Telling) {
  const { period, where } = core.scene.view;
  const only = governorateOf(core);
  const fresh = new Map<string, Fresh>();
  for (const story of core.scene.stories) {
    if (story.reach !== 'governorate') continue;
    const age = telling.age(story);
    const lasting = period.span <= 2 && where.kind !== 'town' && inEachGovernorate(story);
    if (age < 0 || (age >= 1.8 && !lasting)) continue;
    for (const { governorate } of story.places) {
      if (!governorate || (only && governorate !== only)) continue;
      const strength = Math.max(fresh.get(governorate)?.strength ?? (lasting ? 0.5 : 0), 1 - age / 1.8);
      fresh.set(governorate, { strength, tone: core.tone(telling.mark(story) ?? story.mark) });
    }
  }
  return fresh;
}

function paintDot(core: Core, dot: Dot, telling: Telling) {
  const { g, look } = core;
  const told = dot.stories.filter((story) => telling.mark(story));
  if (told.length === 0) return;
  const newest = told.reduce((best, story) => (telling.age(story) < telling.age(best) ? story : best));
  const mark = telling.mark(newest)!;
  const tone = core.tone(mark);
  const icons = hasIcons(core);
  const r = icons ? dot.r : dot.r * Math.sqrt(0.35 + (0.65 * told.length) / dot.stories.length);
  const age = telling.age(newest);
  if (age < 1.4 && !telling.atRest) {
    const spread = age / 1.4;
    g.strokeStyle = `rgba(${tone},${1 - spread})`;
    g.lineWidth = 2;
    g.beginPath();
    g.arc(dot.x, dot.y, r + spread * 30, 0, 7);
    g.stroke();
  }
  core.glow(dot.x, dot.y, r * 2.6, tone, 0.32);
  if (icons && newest.detour) core.barrier(dot.x, dot.y, r);
  else if (icons) core.sign(dot.x, dot.y, r, newest.thing, mark);
  else plainDot(core, dot.x, dot.y, r, mark);
  if (dot !== core.hover) return;
  g.strokeStyle = look.text;
  g.lineWidth = 2;
  g.beginPath();
  g.arc(dot.x, dot.y, r + 3.5, 0, 7);
  g.stroke();
}

function plainDot(core: Core, x: number, y: number, r: number, mark: Mark) {
  const { g, look } = core;
  const tone = `rgb(${core.tone(mark)})`;
  if (mark === 'announced') core.diamond(x, y, r);
  else {
    g.beginPath();
    if (mark === 'stopped') g.roundRect(x - r * 0.88, y - r * 0.88, r * 1.76, r * 1.76, 2);
    else g.arc(x, y, r, 0, 7);
  }
  const hollow = mark === 'started' ? look.begin : mark === 'needed' ? look.need : null;
  g.fillStyle = hollow ?? tone;
  g.fill();
  if (!hollow) return;
  g.strokeStyle = tone;
  g.lineWidth = 1.9;
  g.beginPath();
  g.arc(x, y, r - 0.7, 0, 7);
  g.stroke();
}

/* ---------- the long view: every place is a light ---------- */

const stamps = new Map<string, HTMLCanvasElement>();

/** One soft light, painted once for each colour and then stamped: hundreds of gradients a frame would be slow. */
function stampOf(tone: string): HTMLCanvasElement {
  let stamp = stamps.get(tone);
  if (!stamp) {
    stamp = document.createElement('canvas');
    stamp.width = stamp.height = 96;
    const g = stamp.getContext('2d')!;
    const light = g.createRadialGradient(48, 48, 0, 48, 48, 48);
    for (const [at, alpha] of [[0, 0.85], [0.16, 0.42], [0.5, 0.1], [1, 0]]) light.addColorStop(at, `rgba(${tone},${alpha})`);
    g.fillStyle = light;
    g.fillRect(0, 0, 96, 96);
    stamps.set(tone, stamp);
  }
  return stamp;
}

/** What came back shines the most; work that has only begun stays dim until it is finished. */
function paintLights(core: Core, telling: Telling) {
  const { g, look } = core;
  const good: { dot: Dot; open: boolean; r: number }[] = [];
  const bad: { dot: Dot; stopped: boolean; r: number }[] = [];
  const dark = look.glow === 1;
  for (const dot of core.dots) {
    const told = dot.stories.filter((story) => telling.mark(story));
    if (told.length === 0) continue;
    const open = told.some((story) => telling.mark(story) === 'open');
    const newest = telling.mark(told.reduce((best, story) => (telling.age(story) < telling.age(best) ? story : best)))!;
    const r = lightSize(core, told.length);
    if (open || newest === 'started') good.push({ dot, open, r });
    else bad.push({ dot, stopped: newest === 'stopped', r });
  }
  const stamp = stampOf(look.gold);
  g.save();
  if (dark) g.globalCompositeOperation = 'lighter';
  for (const { dot, open, r } of good) {
    const R = r * (open ? 5.2 : 3);
    g.globalAlpha = open ? 0.8 : 0.34;
    g.drawImage(stamp, dot.x - R, dot.y - R, 2 * R, 2 * R);
  }
  g.restore();
  for (const { dot, open, r } of good) {
    g.beginPath();
    g.arc(dot.x, dot.y, open ? r * 0.72 : r * 0.6, 0, 7);
    g.fillStyle = !open ? `rgba(${look.gold},.62)` : dark ? look.hot : `rgb(${look.gold})`;
    g.fill();
  }
  for (const { dot, stopped, r } of bad) {
    g.beginPath();
    if (stopped) {
      g.roundRect(dot.x - r * 0.7, dot.y - r * 0.7, r * 1.4, r * 1.4, 1.2);
      g.fillStyle = `rgb(${look.red})`;
      g.fill();
      continue;
    }
    g.arc(dot.x, dot.y, r * 0.72, 0, 7);
    g.strokeStyle = `rgb(${look.ice})`;
    g.lineWidth = 1.3;
    g.stroke();
  }
  if (!core.hover) return;
  g.strokeStyle = look.text;
  g.lineWidth = 2;
  g.beginPath();
  g.arc(core.hover.x, core.hover.y, core.hover.r + 4, 0, 7);
  g.stroke();
}

/* ---------- names ---------- */

function paintNames(core: Core, telling: Telling) {
  const { g, look, small, labels } = core;
  const only = governorateOf(core);
  for (const label of labels) {
    if (!label.away || !small) continue;
    const [dx, dy] = [label.center.x - label.x, label.center.y - label.y];
    const edge = Math.min((label.w + 3) / Math.abs(dx || 0.01), (label.h + 1) / Math.abs(dy || 0.01));
    if ((1 - edge) * Math.hypot(dx, dy) <= 14) continue;
    g.strokeStyle = `rgba(${look.edge},.8)`;
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(label.x + dx * edge, label.y + dy * edge);
    g.lineTo(label.center.x, label.center.y);
    g.stroke();
  }
  core.centerWords();
  for (const label of core.dotLabels) {
    if (label.dot && !label.dot.stories.some((story) => telling.mark(story))) continue;
    if (label.quiet) {
      g.fillStyle = look.dot;
      g.beginPath();
      g.arc(label.quiet.x, label.quiet.y, 2.4, 0, 7);
      g.fill();
    }
    core.word(label.text, label.box.x, label.box.y, label.size, label.own ? 700 : 500, label.own ? look.text : label.quiet || label.land ? look.faint : look.soft);
  }
  g.textBaseline = 'middle';
  g.direction = 'rtl';
  for (const label of labels) {
    const count = only ? 0 : countIn(core, label.id, (story) => telling.mark(story) !== null);
    const name = GOVERNORATES_BY_ID[label.id].nameAr;
    const right = label.x + label.w - 3;
    g.textAlign = 'right';
    core.word(name, right, label.y, label.size, 600, count || only ? look.soft : look.faint);
    if (!count) continue;
    g.textAlign = 'left';
    core.word(String(count), label.x - label.w + 3, label.y, label.size, 700, look.num);
  }
  if (core.hover && !core.dotLabels.some((label) => label.dot === core.hover)) paintHoverName(core, core.hover);
}

function paintHoverName(core: Core, dot: Dot) {
  const { g, look } = core;
  const text = `${dot.name} · ${dot.stories.length}`;
  g.font = core.font(16, 600);
  const w = g.measureText(text).width + 22;
  const x = Math.max(w / 2 + 6, Math.min(core.width - w / 2 - 6, dot.x));
  const y = dot.y - dot.r - 26;
  g.fillStyle = look.text;
  g.beginPath();
  g.roundRect(x - w / 2, y - 15, w, 30, 8);
  g.fill();
  g.fillStyle = look.page;
  g.textAlign = 'center';
  g.fillText(text, x, y + 1);
}
