// The inside of the bus around its windows: the roof, the walls, what hangs on them and their lights.
import type { Light } from './light';
import { shape, type Box, type Canvas, type Point } from './street';

/** Where the roof and the walls meet the back of the bus. */
interface Corners {
  l: number;
  r: number;
  t: number;
  b: number;
}
const FRAME = 14;
const cornersOf = ({ x, y, w, h }: Box): Corners => ({ l: x - FRAME, r: x + w + FRAME, t: y - FRAME * 0.7, b: y + h + FRAME });

/** One side window, from `near` to `far` along its wall as a share of it. They open towards the player. */
function pane(rear: Box, width: number, side: 1 | -1, far: number, near: number): Point[] {
  const { l, r } = cornersOf(rear);
  const reach = side < 0 ? l : width - r;
  const x = (u: number): number => (side < 0 ? l - u * l : r + u * reach);
  const top = (u: number): number => rear.y + 4 - u * reach * 0.3;
  const bottom = (u: number): number => rear.y + rear.h - 4 + u * reach * 0.62;
  return [[x(far), top(far)], [x(near), top(near)], [x(near), bottom(near)], [x(far), bottom(far)]];
}

/** Every window, as holes in the walls. */
function windows(rear: Box, width: number, into: Path2D): Path2D {
  into.roundRect(rear.x, rear.y, rear.w, rear.h, 16);
  for (const side of [-1, 1] as const) {
    for (const [first, ...rest] of [pane(rear, width, side, 0.1, 0.46), pane(rear, width, side, 0.56, 1.02)]) {
      into.moveTo(...first);
      for (const point of rest) into.lineTo(...point);
      into.closePath();
    }
  }
  return into;
}

function seams(c: Canvas, { l, r, t, b }: Corners, width: number, height: number): void {
  c.strokeStyle = '#0002';
  c.lineWidth = 2;
  c.beginPath();
  for (const [x, edge] of [[0, l], [width, r]]) {
    c.moveTo(x, 0);
    c.lineTo(edge, t);
    c.lineTo(edge, b);
    c.lineTo(x, height);
  }
  c.stroke();
}

/** The roof and the walls. They never move during a line, so they are painted once, on a sheet of their own. */
export function paintShell(c: Canvas, light: Light, rear: Box, width: number, height: number): void {
  const corners = cornersOf(rear);
  const { l, r, t, b } = corners;
  const shell = new Path2D();
  shell.rect(0, 0, width, height);
  windows(rear, width, shell);
  c.fillStyle = light.side;
  c.fill(shell, 'evenodd');
  c.save();
  c.clip(shell, 'evenodd');
  shape(c, [[0, 0], [width, 0], [r, t], [l, t]], light.roof);
  const shade = c.createLinearGradient(0, b, 0, height);
  shade.addColorStop(0, '#0000');
  shade.addColorStop(1, '#0006');
  c.fillStyle = shade;
  c.fillRect(0, b, width, height - b);
  shape(c, [[l, b + 8], [r, b + 8], [width, height], [0, height]], '#0002');
  seams(c, corners, width, height);
  c.restore();
  c.strokeStyle = '#2b2440';
  c.lineWidth = 5;
  c.stroke(windows(rear, width, new Path2D()));
  if (light.dark) {
    c.fillStyle = `rgba(16,12,48,${light.dark})`;
    c.fillRect(0, 0, width, height);
  }
}

/** Strips of light along the roof: blue at night, every colour in the party. */
export function neon(c: Canvas, { lit }: Light, rear: Box, width: number, time: number, party: boolean): void {
  if (!party && lit <= 0.4) return;
  const { l, r, t } = cornersOf(rear);
  const hue = (time * 140) % 360;
  c.lineCap = 'round';
  for (const [turn, from, to] of [[0, 0, l], [210, width, r]]) {
    for (const [wide, clear] of [[22, 0.16], [13, 0.28], [party ? 6 : 4, 1]]) {
      c.strokeStyle = party ? `hsl(${hue + turn} 100% 62% / ${clear})` : `rgb(89 225 255 / ${clear})`;
      c.lineWidth = wide;
      c.beginPath();
      c.moveTo(from, 0);
      c.lineTo(to, t);
      c.stroke();
    }
  }
}

const THREADS = ['#ffc62e', '#d8352f', '#ffc62e', '#1fa3a5'];
/** The fringe over the back window. */
export function fringe(c: Canvas, { x, y, w }: Box, time: number): void {
  c.lineWidth = 4.4;
  c.lineCap = 'round';
  for (let i = 0; 7 + i * 8.5 < w - 4; i++) {
    const hangs = x + 7 + i * 8.5;
    c.strokeStyle = THREADS[i % THREADS.length];
    c.beginPath();
    c.moveTo(hangs, y + 3);
    c.lineTo(hangs + Math.sin(time * 5 + i * 0.5) * 1.6, y + 11);
    c.stroke();
  }
}
