import type { Story } from '@/Domain/newsMap/types';
import { LOOKS } from './look';
import { seededRandom, type Core } from './core';

/**
 * News for the whole country has no place on the map. It is told over a drawn
 * city where only the building it is about is lit: a university, a school, or an
 * office for the rest. No street or building in it is a real one.
 */

type Kind = 'uni' | 'school' | 'office' | 'park' | 'homes';
type Point = [number, number];

interface Paint {
  fill: string;
  line: string;
}

/** A face is lit from above, dimmer on the left wall, darkest on the right. */
interface Faces {
  top: string;
  left: string;
  right: string;
  edge: string;
  window: string;
}

const hsl = (value: string, alpha = 1) => `hsl(${value} / ${alpha})`;
const faces = (top: string, left: string, right: string, edge: string, window: string): Faces => ({ top: hsl(top), left: hsl(left), right: hsl(right), edge: hsl(edge), window: hsl(window) });

const NIGHT = {
  ground: hsl('232 54% 11%'), dash: hsl('231 30% 30%'), path: hsl('222 26% 32%'), pole: hsl('228 40% 76%'), trunk: hsl('200 20% 38%'), light: hsl('38 95% 58%', 0.5),
  paving: { fill: hsl('232 46% 15%'), line: hsl('231 36% 24%') }, litPaving: { fill: hsl('30 52% 21%', 0.75), line: hsl('41 92% 68%', 0.7) },
  grass: { fill: hsl('218 38% 16%'), line: hsl('215 30% 27%') }, tree: { fill: hsl('196 32% 25%'), line: hsl('190 28% 40%') }, panel: hsl('222 52% 32%'),
  plain: faces('231 34% 25%', '232 42% 18%', '233 48% 14%', '229 38% 40%', '230 36% 27%'),
  lit: faces('36 46% 46%', '33 48% 30%', '30 52% 21%', '41 92% 68%', '43 100% 70%'),
};

const DAY: typeof NIGHT = {
  ground: hsl('228 40% 93%'), dash: hsl('230 26% 74%'), path: hsl('36 26% 72%'), pole: hsl('231 30% 44%'), trunk: hsl('26 24% 42%'), light: hsl('38 95% 58%', 0.5),
  paving: { fill: hsl('230 36% 89%'), line: hsl('230 26% 80%') }, litPaving: { fill: hsl('34 90% 45%', 0.75), line: hsl('30 92% 34%', 0.7) },
  grass: { fill: hsl('110 28% 82%'), line: hsl('112 22% 70%') }, tree: { fill: hsl('140 26% 58%'), line: hsl('142 28% 42%') }, panel: hsl('222 48% 66%'),
  plain: faces('0 0% 100%', '230 32% 87%', '230 30% 80%', '231 30% 58%', '230 34% 74%'),
  lit: faces('41 96% 72%', '38 88% 56%', '34 90% 45%', '30 92% 34%', '48 100% 90%'),
};

/** From one block to the next, in the city's own units; a block is four wide. */
const PITCH = 5.2;
const SLANT = 0.866;
const FLOOR = 0.62;

const BUILDING: Record<string, Kind> = { uni: 'uni', school: 'school' };

/** What stands around the lit building; everything else is homes. */
const AROUND: Record<string, Kind> = { '-1,1': 'park', '1,-2': 'park', '2,1': 'school', '-2,-1': 'office', '0,3': 'park', '-3,2': 'uni' };

class Pen {
  tone: Faces;
  constructor(readonly g: CanvasRenderingContext2D, readonly unit: number, readonly origin: Point, readonly colors: typeof NIGHT) {
    this.tone = colors.plain;
  }

  at(a: number, b: number, z = 0): Point {
    return [this.origin[0] + (a - b) * SLANT * this.unit, this.origin[1] + ((a + b) / 2 - z) * this.unit];
  }

  shape(points: readonly Point[], { fill, line }: Paint, width = 0.8) {
    const { g } = this;
    g.beginPath();
    points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
    g.fillStyle = fill;
    g.fill();
    g.strokeStyle = line;
    g.lineWidth = width;
    g.stroke();
  }

  line(points: readonly Point[], color: string, width: number, dash: number[] = []) {
    const { g } = this;
    g.beginPath();
    points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.strokeStyle = color;
    g.lineWidth = width;
    g.setLineDash(dash);
    g.stroke();
    g.setLineDash([]);
  }

  /** A flat piece of ground or roof. */
  flat(a: number, b: number, da: number, db: number, z: number, paint: Paint = { fill: this.tone.top, line: this.tone.edge }) {
    this.shape([this.at(a, b, z), this.at(a + da, b, z), this.at(a + da, b + db, z), this.at(a, b + db, z)], paint);
  }

  leftWall(a0: number, a1: number, b: number, z0: number, z1: number, fill = this.tone.left, line = this.tone.edge) {
    this.shape([this.at(a0, b, z0), this.at(a1, b, z0), this.at(a1, b, z1), this.at(a0, b, z1)], { fill, line });
  }

  rightWall(a: number, b0: number, b1: number, z0: number, z1: number, fill = this.tone.right, line = this.tone.edge) {
    this.shape([this.at(a, b0, z0), this.at(a, b1, z0), this.at(a, b1, z1), this.at(a, b0, z1)], { fill, line });
  }

  box(a: number, b: number, da: number, db: number, z: number, height: number) {
    this.leftWall(a, a + da, b + db, z, z + height);
    this.rightWall(a + da, b, b + db, z, z + height);
    this.flat(a, b, da, db, z + height);
  }

  windows(a: number, b: number, da: number, db: number, z: number, height: number, floors: number, left: number, right: number) {
    const { window } = this.tone;
    const storey = height / floors;
    for (let i = 0; i < floors; i++) {
      const [low, high] = [z + (i + 0.3) * storey, z + (i + 0.78) * storey];
      for (let k = 0; k < left; k++) this.leftWall(a + (da / left) * (k + 0.26), a + (da / left) * (k + 0.74), b + db, low, high, window, window);
      for (let k = 0; k < right; k++) this.rightWall(a + da, b + (db / right) * (k + 0.26), b + (db / right) * (k + 0.74), low, high, window, window);
    }
  }

  cylinder(a: number, b: number, radius: number, z: number, height: number) {
    const { g, tone } = this;
    const [x, y] = this.at(a, b, z);
    const top = this.at(a, b, z + height)[1];
    const [rx, ry] = [radius * 1.22 * this.unit, radius * 0.7 * this.unit];
    g.strokeStyle = tone.edge;
    g.lineWidth = 0.8;
    g.beginPath();
    g.ellipse(x, y, rx, ry, 0, Math.PI, 0, true);
    g.lineTo(x + rx, top);
    g.lineTo(x - rx, top);
    g.closePath();
    g.fillStyle = tone.left;
    g.fill();
    g.stroke();
    g.beginPath();
    g.ellipse(x, top, rx, ry, 0, 0, 7);
    g.fillStyle = tone.top;
    g.fill();
    g.stroke();
  }

  tree(a: number, b: number, size = 1) {
    const { g, colors } = this;
    const [x, y] = this.at(a, b);
    const radius = this.unit * 0.34 * size;
    this.line([[x, y], [x, y - radius * 1.1]], colors.trunk, 1);
    g.beginPath();
    g.ellipse(x, y - radius * 2, radius, radius * 1.3, 0, 0, 7);
    g.fillStyle = colors.tree.fill;
    g.fill();
    g.strokeStyle = colors.tree.line;
    g.lineWidth = 0.7;
    g.stroke();
  }
}

/* ---------- one block each ---------- */

function drawHomes(pen: Pen, a: number, b: number, random: () => number, low: boolean) {
  const floors = () => (low ? 2 + Math.floor(random() * 1.6) : 3 + Math.floor(random() * 3.2));
  const house = (x: number, y: number, dx: number, dy: number, count: number) => {
    const height = count * FLOOR;
    pen.box(x, y, dx, dy, 0, height);
    pen.windows(x, y, dx, dy, 0, height, count, Math.max(2, Math.round(dx / FLOOR)), Math.max(2, Math.round(dy / FLOOR)));
    for (let i = 0; i < 1 + Math.floor(random() * 2.4); i++) pen.cylinder(x + 0.35 + i * 0.42, y + 0.36, 0.13, height, 0.26);
    if (random() < 0.45) return;
    // The solar panels every roof has.
    const [p, q] = [x + dx * 0.45, y + dy * 0.55];
    pen.shape([pen.at(p, q + 0.5, height + 0.06), pen.at(p + 0.7, q + 0.5, height + 0.06), pen.at(p + 0.7, q, height + 0.34), pen.at(p, q, height + 0.34)], { fill: pen.colors.panel, line: pen.tone.edge }, 0.6);
  };
  if (random() < 0.55) {
    house(a + 0.2, b + 0.2, 1.65, 1.65, floors());
    house(a + 2.15, b + 0.2, 1.65, 1.65, floors());
    house(a + 0.2, b + 2.15, 1.65, 1.65, floors());
    if (random() > 0.4) house(a + 2.15, b + 2.15, 1.65, 1.65, Math.max(2, floors() - 1));
    else [[2.7, 2.7, 1], [3.3, 3.2, 0.8]].forEach(([x, y, size]) => pen.tree(a + x, b + y, size));
    return;
  }
  house(a + 0.2, b + 0.25, 3.6, 1.5, floors());
  if (random() > 0.5) {
    house(a + 0.2, b + 2.25, 1.5, 1.5, floors());
    pen.tree(a + 2.5, b + 3);
    pen.tree(a + 3.3, b + 3.1, 0.85);
  } else house(a + 0.2, b + 2.2, 3.6, 1.5, Math.max(2, floors() - 1));
}

function drawPark(pen: Pen, a: number, b: number) {
  pen.line([pen.at(a, b + 2), pen.at(a + 4, b + 2)], pen.colors.path, 2);
  pen.line([pen.at(a + 2, b), pen.at(a + 2, b + 4)], pen.colors.path, 2);
  for (const [x, y, size] of [[0.7, 0.7, 0.9], [1.4, 1.2, 0.7], [2.8, 0.8, 0.8], [3.5, 1.3, 0.9], [0.6, 2.7, 0.8], [1.4, 3.4, 0.9], [2.7, 2.8, 0.7], [3.4, 3.4, 0.9]]) pen.tree(a + x, b + y, size);
}

function drawOffice(pen: Pen, A: number, B: number) {
  const [a, b] = [A + 0.35, B + 0.5];
  pen.tree(A + 0.4, B + 3.4, 0.7);
  pen.box(a, b, 3.3, 1.9, 0, 2.1);
  pen.windows(a, b, 3.3, 1.9, 0, 2.1, 3, 7, 4);
  pen.box(a - 0.08, b - 0.08, 3.46, 2.06, 2.1, 0.14);
  pen.box(a + 1, b + 1.9, 1.3, 0.5, 0, 0.12);
  for (let i = 0; i < 4; i++) pen.leftWall(a + 1.02 + i * 0.37, a + 1.14 + i * 0.37, b + 2.4, 0.12, 1.5, pen.tone.top);
  pen.box(a + 0.92, b + 1.9, 1.46, 0.55, 1.5, 0.2);
  pen.tree(A + 3.6, B + 3.2, 0.8);
  pen.tree(A + 2.9, B + 3.6, 0.7);
}

function drawSchool(pen: Pen, A: number, B: number) {
  const [a, b] = [A + 0.3, B + 0.3];
  pen.box(a, b, 3.4, 1.15, 0, 1.4);
  pen.windows(a, b, 3.4, 1.15, 0, 1.4, 2, 6, 2);
  pen.box(a, b + 1.15, 1.1, 2, 0, 1.4);
  pen.windows(a, b + 1.15, 1.1, 2, 0, 1.4, 2, 2, 4);
  // The yard with its ball court.
  const court = [pen.at(a + 1.5, b + 1.6), pen.at(a + 3.3, b + 1.6), pen.at(a + 3.3, b + 3.2), pen.at(a + 1.5, b + 3.2)];
  pen.line([...court, court[0]], pen.tone.edge, 1);
  pen.line([pen.at(a + 2.4, b + 1.6), pen.at(a + 2.4, b + 3.2)], pen.tone.edge, 1);
  pen.line([pen.at(a + 3.3, b + 2.4), pen.at(a + 3.3, b + 2.4, 1)], pen.colors.pole, 1.3);
  pen.rightWall(a + 3.3, b + 2.15, b + 2.65, 0.75, 1.1, pen.tone.top);
  pen.box(A + 3.82, B + 0.2, 0.08, 3.6, 0, 0.28);
  pen.box(A + 0.1, B + 3.75, 3.8, 0.08, 0, 0.28);
}

function drawUniversity(pen: Pen, A: number, B: number) {
  const [a, b] = [A + 0.2, B + 0.7];
  pen.tree(A + 0.5, B + 0.4, 0.8);
  pen.tree(A + 3.6, B + 0.4, 0.8);
  pen.box(a, b, 3.6, 1.5, 0, 1.35);
  pen.windows(a, b, 3.6, 1.5, 0, 1.35, 2, 8, 3);
  pen.box(a + 1.05, b - 0.1, 1.5, 1.9, 0, 1.8);
  pen.box(a + 0.95, b + 1.8, 1.7, 0.55, 0, 0.16);
  for (let i = 0; i < 4; i++) pen.leftWall(a + 1.1 + i * 0.42, a + 1.22 + i * 0.42, b + 2.2, 0.16, 1.35, pen.tone.top);
  const { left, top, edge } = pen.tone;
  const front = b + 2.25;
  pen.shape([pen.at(a + 0.98, front, 1.35), pen.at(a + 2.62, front, 1.35), pen.at(a + 1.8, front, 1.95)], { fill: left, line: edge });
  pen.shape([pen.at(a + 2.62, front, 1.35), pen.at(a + 2.62, b + 1.75, 1.35), pen.at(a + 1.8, b + 1.75, 1.95), pen.at(a + 1.8, front, 1.95)], { fill: top, line: edge });
  // A flat round hall with a graduation cap's square on it.
  pen.cylinder(a + 1.8, b + 0.85, 0.5, 1.8, 0.42);
  pen.flat(a + 1.1, b + 0.15, 1.4, 1.4, 2.34);
  pen.tree(A + 0.9, B + 3.5, 0.7);
  pen.tree(A + 3.2, B + 3.5, 0.7);
}

export function paintCity(core: Core, story: Story) {
  const { g, width, height } = core;
  const colors = core.look === LOOKS.dark ? NIGHT : DAY;
  const unit = width > 620 ? Math.min(27, width / 34) : Math.min(17, width / 24.4);
  const lit = BUILDING[story.thing] ?? 'office';
  // The lit building stands a little above the middle: the bar under the map covers the rest.
  const pen = new Pen(g, unit, [width / 2, height * 0.46 - 2 * unit], colors);
  g.save();
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.fillStyle = colors.ground;
  g.fillRect(0, 0, width, height);
  const far = Math.ceil((width / SLANT + height * 2) / unit / PITCH / 2) + 2;
  for (let i = -far; i <= far; i++) {
    const middle = i * PITCH - 0.6;
    pen.line([pen.at(middle, -far * PITCH), pen.at(middle, far * PITCH)], colors.dash, 1, [5, 8]);
    pen.line([pen.at(-far * PITCH, middle), pen.at(far * PITCH, middle)], colors.dash, 1, [5, 8]);
  }
  // From the back to the front, so that what is near covers what is far.
  for (let row = -2 * far; row <= 2 * far; row++) {
    for (let i = Math.max(-far, row - far); i <= Math.min(far, row + far); i++) {
      const j = row - i;
      const [a, b] = [i * PITCH, j * PITCH];
      const [x, y] = pen.at(a + 2, b + 2);
      if (x < -unit * 5 || x > width + unit * 5 || y < -unit * 4 || y > height + unit * 8) continue;
      const isLit = i === 0 && j === 0;
      const kind = isLit ? lit : AROUND[`${i},${j}`] ?? 'homes';
      pen.tone = isLit ? colors.lit : colors.plain;
      if (isLit) {
        g.save();
        g.translate(x, y);
        g.scale(1, 0.6);
        const glow = g.createRadialGradient(0, 0, 0, 0, 0, unit * 5.4);
        glow.addColorStop(0, colors.light);
        glow.addColorStop(1, 'transparent');
        g.fillStyle = glow;
        g.fillRect(-unit * 5.4, -unit * 5.4, unit * 10.8, unit * 10.8);
        g.restore();
      }
      pen.flat(a, b, 4, 4, 0, kind === 'park' ? colors.grass : isLit ? colors.litPaving : colors.paving);
      if (kind === 'uni') drawUniversity(pen, a, b);
      else if (kind === 'school') drawSchool(pen, a, b);
      else if (kind === 'office') drawOffice(pen, a, b);
      else if (kind === 'park') drawPark(pen, a, b);
      // Homes right in front of the lit building stay low.
      else drawHomes(pen, a, b, seededRandom((i + 31) * 7919 + (j + 17) * 104729), (i === 1 || j === 1) && i + j > 0 && i + j < 4);
    }
  }
  g.restore();
}
