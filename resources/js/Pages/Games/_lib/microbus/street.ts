// A street of the chosen city running away behind the bus, with its landmark at the end.
import type { City } from './cities';
import { landmark, scatter } from './landmarks';
import type { Light } from './light';
import { SIGN_FONT, SIGNS, lettering } from './signs';
import type { CarKind, Writing } from './writings';

export type Canvas = CanvasRenderingContext2D;
export type Point = readonly [x: number, y: number];
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** The backs of the cars as pictures, without their writing. */
export type CarPictures = Partial<Record<CarKind, HTMLImageElement>>;

/** What the street looks like in this frame. */
export interface StreetFrame {
  city: City;
  light: Light;
  /** The window it is seen through, or the whole picture. */
  view: Box;
  /** The size of the whole picture. */
  width: number;
  height: number;
  /** Where the horizon is in the view, when the street is all there is to see. */
  horizon: number | null;
  /** Seconds, for what moves by itself. */
  time: number;
  /** How far the bus has gone. */
  gone: number;
  /** A painted car, and how much of its visit is over. */
  passer: { writing: Writing; share: number } | null;
  pictures: CarPictures;
}

export function shape(c: Canvas, points: readonly Point[], fill: string): void {
  c.fillStyle = fill;
  c.beginPath();
  points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
  c.fill();
}
const disc = (c: Canvas, x: number, y: number, r: number, fill: string): void => {
  c.fillStyle = fill;
  c.beginPath();
  c.arc(x, y, r, 0, 7);
  c.fill();
};
const wrap = (n: number, m: number): number => ((n % m) + m) % m;

// ---- The sky, the landmark and the ground -----------------------------------------------------------

let film: Canvas | null = null;
/** The landmark alone in the light of the hour, on a sheet 1.2 `w` wide and 0.7 `w` high. */
function tinted(city: City, { tint }: Light, w: number, time: number): HTMLCanvasElement {
  film ??= document.createElement('canvas').getContext('2d')!;
  const sheet = film.canvas;
  const [width, height] = [Math.round(w * 2.4), Math.round(w * 1.4)];
  if (sheet.width !== width || sheet.height !== height) Object.assign(sheet, { width, height });
  film.setTransform(1, 0, 0, 1, 0, 0);
  film.globalCompositeOperation = 'source-over';
  film.clearRect(0, 0, width, height);
  film.scale(2, 2);
  landmark(film, city.id, w * 0.6, w * 0.6, w, time);
  film.globalCompositeOperation = 'source-atop';
  film.globalAlpha = tint[1] * 0.75;
  film.fillStyle = tint[0];
  film.fillRect(0, 0, width, height);
  film.globalAlpha = 1;
  return sheet;
}

/** The sun, or the moon and stars. */
function lamps(c: Canvas, { lit }: Light, box: Box, horizon: number): void {
  const high = horizon - box.y;
  const size = Math.min(box.w, box.h);
  if (lit > 0.8) {
    c.fillStyle = '#fffc';
    for (let i = 0; i < 40; i++) c.fillRect(box.x + box.w * scatter(i), box.y + high * scatter(i + 60) * 0.7, 1.6, 1.6);
    disc(c, box.x + box.w * 0.82, box.y + high * 0.28, size * 0.045, '#fff4cf');
  } else disc(c, box.x + box.w * 0.8, box.y + high * (lit ? 0.72 : 0.25), size * 0.06, lit ? '#ffe6a8' : '#fff6cf');
}

/** Everything behind the houses, in a box: the landmark is `w` wide and stands at `x` on the horizon. */
export function backdrop(c: Canvas, city: City, light: Light, box: Box, [x, horizon]: Point, w: number, time: number): void {
  const sky = c.createLinearGradient(0, box.y, 0, horizon);
  light.sky.forEach((colour, i) => sky.addColorStop(i, colour));
  c.fillStyle = sky;
  c.fillRect(box.x, box.y, box.w, box.h);
  lamps(c, light, box, horizon);
  if (light.tint[1]) c.drawImage(tinted(city, light, w, time), x - w * 0.6, horizon - w * 0.6, w * 1.2, w * 0.7);
  else landmark(c, city.id, x, horizon, w, time);
  if (light.lit > 0.4) {
    c.fillStyle = '#ffd87a';
    for (let i = 0; i < 26; i++) {
      c.fillRect(x + (scatter(i + 7) - 0.5) * w * 0.9, horizon - w * 0.02 - scatter(i + 90) * w * 0.1, Math.max(w / 160, 1.2), Math.max(w / 130, 1.4));
    }
  }
  c.fillStyle = light.road;
  c.fillRect(box.x, horizon, box.w, box.y + box.h - horizon);
}

/** A small picture of a city, for the card between two lines. */
export function postcard(c: Canvas, city: City, light: Light, w: number, h: number): void {
  backdrop(c, city, light, { x: 0, y: 0, w, h }, [w / 2, h * 0.82], Math.min(w, h * 1.5), 1);
}

// ---- The houses on both sides -------------------------------------------------------------------------

/** From here to the last house. */
const FAR = 7.2;
const KERB = 0.62;
interface House {
  id: number;
  side: 1 | -1;
  z: number;
  tall: number;
  /** How far it stands from the road. */
  back: number;
}
const HOUSES: readonly House[] = Array.from({ length: 10 }, (_, i) => ({
  id: i,
  side: i % 2 ? 1 : -1,
  z: Math.floor(i / 2) * (FAR / 5) + (i % 2) * 0.35,
  tall: 1.5 + scatter(i) * 1.5,
  back: scatter(i + 40) * 0.35,
}));
const SHUTTERS = ['#b8433a', '#2f7f79', '#c98a22'];

/** A point of the street on the picture: `z` is how far away it is. */
type At = (x: number, y: number, z: number) => Point;

function house(c: Canvas, { id, side, tall, back }: House, z: number, at: At, open: boolean, { wall, lit }: Light): void {
  const x = side * ((open ? 1.9 : 2.1) + back);
  const end = z + 1.25;
  /** A piece of the wall that runs along the road. */
  const along = (from: number, to: number, top: number, bottom: number): Point[] => [at(x, top, from), at(x, top, to), at(x, bottom, to), at(x, bottom, from)];
  c.globalAlpha = Math.min((FAR + 0.3 - z) / 1.6, 1);
  shape(c, [at(x, -tall, z), at(x + side * 3, -tall, z), at(x + side * 3, KERB, z), at(x, KERB, z)], wall[1]);
  shape(c, along(z, end, -tall, KERB), wall[id % 3 === 1 ? 2 : 0]);
  for (let column = 0; column < 3; column++) {
    for (let row = 0; row < Math.floor(tall); row++) {
      const from = z + 0.14 + column * 0.38;
      const top = -tall + 0.3 + row * 0.85;
      const bright = lit > 0 && scatter(id * 9 + column * 3 + row) < lit * 0.6;
      shape(c, along(from, from + 0.21, top, top + 0.42), bright ? '#ffd87a' : 'rgba(40,46,74,.42)');
    }
  }
  shape(c, along(z + 0.1, end - 0.1, 0.15, KERB), SHUTTERS[(id >> 1) % 3]);
  c.globalAlpha = 1;
}

// ---- What drives behind us -----------------------------------------------------------------------------

function taxi(c: Canvas, [vx, vy]: Point, scale: number, { lit }: Light, time: number): void {
  const unit = scale / (3.1 + Math.sin(time * 0.5) * 0.5);
  c.save();
  c.translate(vx + Math.sin(time * 0.31) * unit * 0.16, vy + KERB * unit);
  c.scale(unit / 100, unit / 100);
  c.fillStyle = '#0004';
  c.fillRect(-46, -6, 92, 8);
  c.fillStyle = '#f7b900';
  c.beginPath();
  c.roundRect(-44, -44, 88, 36, 9);
  c.fill();
  shape(c, [[-34, -42], [-25, -66], [25, -66], [34, -42]], '#f7b900');
  shape(c, [[-28, -43], [-21, -61], [21, -61], [28, -43]], '#2b3350');
  for (const x of [-32, 32]) disc(c, x, -29, 7, lit > 0.4 ? '#fff6c8' : '#f4f1e6');
  c.fillStyle = '#23263a';
  c.fillRect(-18, -30, 36, 11);
  c.fillRect(-42, -10, 16, 10);
  c.fillRect(26, -10, 16, 10);
  c.restore();
}

/** A painted car: in from the side, near for long enough to be read, then away down the road. */
function passing(c: Canvas, { view, time, pictures }: StreetFrame, { writing, share }: NonNullable<StreetFrame['passer']>, [vx, vy]: Point): void {
  const sign = SIGNS[writing.kind];
  const near = Math.min((view.w * 0.92) / sign.w, (view.h * 0.6) / sign.h);
  const far = view.w / 1500;
  const leaving = Math.max((share - 0.7) / 0.3, 0) ** 1.6;
  const scale = near / (1 + leaving * (near / far - 1));
  const missing = (1 - Math.min(share / 0.09, 1)) ** 3;
  const sway = writing.cross ? Math.sin(time * 5) * view.w * 0.07 * (scale / near) : Math.sin(time * 9) * 0.8;
  const ground = view.y + view.h * 0.56 + (176 - sign.y - sign.h / 2) * near;
  c.save();
  c.translate(vx + missing * view.w * 1.3 + sway + leaving * (1 - leaving) * view.w * 0.3, vy + 3 + (ground - vy) * (scale / near) + Math.sin(time * 17) * 0.7);
  if (writing.cross) c.rotate(Math.sin(time * 5 + 1) * 0.05);
  c.scale(scale, scale);
  c.translate(-120, -176);
  c.globalAlpha = leaving > 0.85 ? Math.max((1 - leaving) / 0.15, 0) : 1;
  const picture = pictures[writing.kind];
  if (picture?.complete && picture.naturalWidth) c.drawImage(picture, 0, 0, 240, 180);
  const { size, x, rows } = lettering(writing, sign);
  Object.assign(c, { direction: 'rtl', textAlign: 'center', fillStyle: sign.ink, font: `700 ${size}px ${SIGN_FONT}` });
  for (const { text, y } of rows) c.fillText(text, x, y);
  c.restore();
}

/** The whole street, in one frame. */
export function drawStreet(c: Canvas, frame: StreetFrame): void {
  const { city, light, view, width, height, horizon, time, gone, passer } = frame;
  const open = horizon !== null;
  const end: Point = [view.x + view.w / 2, view.y + view.h * (horizon ?? 0.64)];
  const scale = Math.max(view.w, 220) * (open ? Math.max(0.62, (height / width) * 0.42) : 0.62);
  const at: At = (x, y, z) => [end[0] + (x * scale) / z, end[1] + (y * scale) / z];
  const wide = open ? Math.min(width * 1.02, end[1] * 1.35) : Math.min(view.w * 0.86, (end[1] - view.y - 14) * 2.05);
  const top = open ? 0 : view.y;
  backdrop(c, city, light, { x: 0, y: top, w: width, h: height - top }, end, wide, time);
  for (let i = 0; i < 9; i++) {
    const z = 0.6 + wrap(i * 1.3 + gone, 11.7);
    shape(c, [at(-0.05, KERB, z), at(0.05, KERB, z), at(0.05, KERB, z + 0.55), at(-0.05, KERB, z + 0.55)], '#fff9');
  }
  HOUSES.map((one) => ({ one, z: 0.3 + wrap(one.z + gone, FAR) }))
    .sort((a, b) => b.z - a.z)
    .forEach(({ one, z }) => house(c, one, z, at, open, light));
  if (!open) taxi(c, end, scale, light, time);
  if (passer) passing(c, frame, passer, end);
}
