import type maplibregl from 'maplibre-gl';
import type { LngLat, Mark, Story } from '@/Domain/newsMap/types';
import type { MapTown } from '@/Domain/newsMap/places';
import type { Reading } from '@/Domain/newsMap/time';
import type { Spot, View } from '@/Domain/newsMap/select';
import { toneOf, type Look } from './look';
import { THING_SHAPES } from './thingShapes';

export const FONT_FAMILY = "'IBM Plex Sans Arabic'";

/** The outline of each governorate, as rings of positions. */
export type Shapes = Record<string, LngLat[][]>;

/** What the page wants to see. The stage draws it and never changes it. */
export interface Scene {
  view: View;
  reading: Reading;
  /** The chosen stories, in the list's order. */
  stories: readonly Story[];
  /** The moment of the slider under the map; the end of the period when it is at rest. */
  moment: number;
  open: Story | null;
}

/** A dot of the map: a place with its stories, and where it lies on the screen after the dots made room for each other. */
export interface Dot extends Spot {
  x: number;
  y: number;
  r: number;
}

/** A rectangle around a middle: `w` and `h` are half of its width and height. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface GovernorateLabel extends Box {
  id: string;
  size: number;
  /** The name stands outside its governorate and is tied to it by a line. */
  away: boolean;
  center: { x: number; y: number };
}

export interface DotLabel {
  name: string;
  text: string;
  box: Box;
  size: number;
  dot?: Dot;
  /** The chosen town itself. */
  own?: boolean;
  /** A town near the chosen one: a small grey dot with its name. */
  quiet?: { x: number; y: number };
  land?: boolean;
}

export const overlaps = (a: Box, b: Box, room: number) => Math.abs(a.x - b.x) < a.w + b.w + room && Math.abs(a.y - b.y) < a.h + b.h + room;
export const easeOut = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : 1 - (1 - t) ** 2.2);

/** A random row that is the same each time for the same story. */
export function seededRandom(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return () => (state = (state * 16807) % 2147483647) / 2147483647;
}

/**
 * What every drawing of the stage shares: the map, the canvas over it, the
 * colours, the scene, and the few strokes they all use.
 */
export class Core {
  readonly g: CanvasRenderingContext2D;
  scene!: Scene;
  towns: readonly MapTown[] = [];
  shapes: Shapes | null = null;
  /** The dots and names as they lie now (`country.ts`). */
  dots: Dot[] = [];
  labels: GovernorateLabel[] = [];
  dotLabels: DotLabel[] = [];
  hover: Dot | null = null;
  /** Set while the picture to share is drawn: nothing lies over it, so what it shows stands in the middle. */
  picturing = false;

  constructor(
    readonly host: HTMLElement,
    readonly canvas: HTMLCanvasElement,
    readonly map: maplibregl.Map,
    public look: Look,
    /** No movement: the reader asked for less of it. */
    readonly still: boolean,
    /** Asks for one more frame. */
    readonly ask: () => void,
  ) {
    this.g = canvas.getContext('2d')!;
  }

  get width() { return this.host.clientWidth; }
  get height() { return this.host.clientHeight; }
  get small() { return this.width < 700; }

  tone(mark: Mark) { return toneOf(this.look, mark); }
  at(point: LngLat) { return this.map.project(point); }

  /** Room for the bars over the map; a picture has none. */
  padding(room: maplibregl.PaddingOptions): maplibregl.PaddingOptions {
    return this.picturing ? { ...room, top: 34, bottom: 34 } : room;
  }
  bar(pixels: number) { return this.picturing ? 8 : pixels; }

  /** Buttons and texts of the page that lie over the map. */
  overlays(except?: Element | null): Box[] {
    if (this.picturing) return [];
    const stage = this.host.getBoundingClientRect();
    return [...this.host.parentElement!.querySelectorAll('[data-over-map],.maplibregl-ctrl-attrib,.maplibregl-ctrl-group')]
      .filter((element) => element !== except)
      .map((element) => element.getBoundingClientRect())
      .filter((rect) => rect.width > 0)
      .map((rect) => ({ x: (rect.left + rect.right) / 2 - stage.left, y: (rect.top + rect.bottom) / 2 - stage.top, w: rect.width / 2, h: rect.height / 2 }));
  }

  /* ---------- words ---------- */

  font(size: number, weight: number) { return `${weight} ${size}px ${FONT_FAMILY}`; }

  /** Half of the width of a name, with a little room. */
  halfWidth(text: string, size: number, weight: number) {
    this.g.font = this.font(size, weight);
    return this.g.measureText(text).width / 2 + 3;
  }

  word(text: string, x: number, y: number, size: number, weight: number, color: string) {
    const { g } = this;
    g.font = this.font(size, weight);
    g.lineWidth = 4;
    g.lineJoin = 'round';
    g.strokeStyle = this.look.halo;
    g.fillStyle = color;
    g.strokeText(text, x, y);
    g.fillText(text, x, y);
  }

  centerWords() {
    this.g.textAlign = 'center';
    this.g.textBaseline = 'middle';
    this.g.direction = 'rtl';
  }

  /* ---------- marks ---------- */

  glow(x: number, y: number, radius: number, tone: string, alpha: number, g = this.g) {
    const light = g.createRadialGradient(x, y, 0, x, y, radius);
    light.addColorStop(0, `rgba(${tone},${alpha * this.look.glow})`);
    light.addColorStop(1, `rgba(${tone},0)`);
    g.fillStyle = light;
    g.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);
  }

  /** The icon of what a story is about. */
  icon(x: number, y: number, radius: number, thing: string, color: string, g = this.g) {
    const scale = (radius * 1.16) / 24;
    g.save();
    g.translate(x - 12 * scale, y - 12 * scale);
    g.scale(scale, scale);
    g.strokeStyle = color;
    g.lineWidth = 2;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    for (const path of pathsOf(thing)) g.stroke(path);
    g.restore();
  }

  badge(x: number, y: number, radius: number, thing: string, tone: string, g = this.g) {
    g.fillStyle = `rgb(${tone})`;
    g.beginPath();
    g.arc(x, y, radius, 0, 7);
    g.fill();
    this.icon(x, y, radius, thing, this.look.on, g);
  }

  /** An announcement is neither back nor stopped, so neither a disc nor a square. */
  diamond(x: number, y: number, radius: number) {
    const { g } = this;
    g.save();
    g.translate(x, y);
    g.rotate(Math.PI / 4);
    g.beginPath();
    g.roundRect(-radius * 0.86, -radius * 0.86, radius * 1.72, radius * 1.72, radius * 0.28);
    g.restore();
  }

  barrier(x: number, y: number, radius: number, quiet = false) {
    const { g, look } = this;
    if (!quiet) this.glow(x, y, radius * 3.4, look.red, 0.45);
    g.fillStyle = `rgb(${look.red})`;
    g.beginPath();
    g.arc(x, y, radius, 0, 7);
    g.fill();
    g.fillStyle = '#fff';
    g.beginPath();
    g.roundRect(x - radius * 0.62, y - radius * 0.2, radius * 1.24, radius * 0.4, 1.5);
    g.fill();
  }

  /** A dot with the news' own icon; its shape and rim say the state. */
  sign(x: number, y: number, radius: number, thing: string, mark: Mark) {
    const { g, look } = this;
    const tone = this.tone(mark);
    if (radius < 2) return;
    if (mark === 'open') {
      this.badge(x, y, radius, thing, tone);
      return;
    }
    if (mark === 'announced') {
      this.diamond(x, y, radius);
      g.fillStyle = `rgb(${tone})`;
      g.fill();
      this.icon(x, y, radius * 0.92, thing, look.on);
      return;
    }
    const square = mark === 'stopped';
    g.beginPath();
    if (square) g.roundRect(x - radius * 0.92, y - radius * 0.92, radius * 1.84, radius * 1.84, 5);
    else g.arc(x, y, radius - 1, 0, 7);
    g.fillStyle = square ? `rgb(${tone})` : mark === 'started' ? look.begin : look.need;
    g.fill();
    if (!square) {
      g.setLineDash(mark === 'started' ? [4, 3] : []);
      g.strokeStyle = `rgb(${tone})`;
      g.lineWidth = 2;
      g.stroke();
      g.setLineDash([]);
    }
    this.icon(x, y, radius, thing, square ? look.on : `rgb(${tone})`);
  }

  /** Follows positions of the earth with the pen. */
  trace(points: readonly LngLat[]) {
    points.forEach((point, i) => {
      const { x, y } = this.at(point);
      if (i) this.g.lineTo(x, y);
      else this.g.moveTo(x, y);
    });
  }

  traceShape(id: string) {
    this.g.beginPath();
    for (const ring of this.shapes?.[id] ?? []) this.trace(ring);
  }
}

const paths = new Map<string, Path2D[]>();

function pathsOf(thing: string): Path2D[] {
  let found = paths.get(thing);
  if (!found) {
    found = (THING_SHAPES[thing] ?? []).map((shape) => new Path2D(shape));
    paths.set(thing, found);
  }
  return found;
}
