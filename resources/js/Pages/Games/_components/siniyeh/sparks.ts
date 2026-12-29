import type { Kind } from '../../_lib/siniyeh/tray';

// Crumbs, sugar and light over the tray, on one canvas. It draws only while
// something is in the air, and sleeps the rest of the time.

/** What falls off each sweet when it is cut: its own colours. */
const CRUMBS: readonly (readonly string[])[] = [
  ['#ffc65c', '#c9780f', '#8fc245'],
  ['#8fc245', '#4c7a1e', '#ffd070'],
  ['#ffffff', '#ff8fb5', '#f0578c'],
  ['#ff7a35', '#fff8e3', '#8fc245'],
  ['#fffaf0', '#f4e2ba', '#e2557f'],
  ['#8ccbfb', '#ffffff', '#4aa6ee'],
  ['#c56a45', '#f7dfb0', '#8b3520'],
];
const SUGAR = ['#ffffff', '#fff3d6'];
const GOLD = ['#ffd35c', '#fff2b8', '#ffb01f'];

type Form = 'crumb' | 'dust' | 'star' | 'ring';

interface Spark {
  form: Form;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Turning, and how fast. */
  turn: number;
  spin: number;
  size: number;
  colour: string;
  /** Seconds it has lived and may live; a negative age waits. */
  age: number;
  life: number;
}

/** Pull down and drag, in pixels and seconds. */
const FALL = 1_150;
const MOST = 420;

const between = (low: number, high: number): number => low + Math.random() * (high - low);
const oneOf = <T>(all: readonly T[]): T => all[Math.floor(Math.random() * all.length)];

export interface Sparks {
  /** A sweet is cut here: `force` from 0 to 1, `after` seconds from now. */
  crumble: (x: number, y: number, cell: number, kind: Kind, force: number, after: number) => void;
  /** A puff of sugar where a piece lands. */
  puff: (x: number, y: number, cell: number) => void;
  /** A ring of light that opens. */
  ring: (x: number, y: number, size: number, after: number) => void;
  /** Gold stars out of a point. */
  stars: (x: number, y: number, count: number, reach: number, after: number) => void;
  stop: () => void;
}

export function createSparks(canvas: HTMLCanvasElement): Sparks {
  const pen = canvas.getContext('2d')!;
  let sparks: Spark[] = [];
  let frame = 0;
  let last = 0;
  /** Asked for once, when the first spark flies: asking on every frame would lay out the page each time. */
  let [wide, high] = [0, 0];

  const fit = (): void => {
    const scale = Math.min(window.devicePixelRatio || 1, 2);
    [wide, high] = [canvas.clientWidth, canvas.clientHeight];
    if (canvas.width !== Math.round(wide * scale) || canvas.height !== Math.round(high * scale)) {
      canvas.width = Math.round(wide * scale);
      canvas.height = Math.round(high * scale);
    }
    pen.setTransform(scale, 0, 0, scale, 0, 0);
  };

  const draw = ({ form, x, y, turn, size, colour, age, life }: Spark): void => {
    const left = 1 - age / life;
    if (form === 'ring') {
      const open = 1 - left ** 3;
      pen.globalAlpha = left;
      pen.strokeStyle = colour;
      pen.lineWidth = size * 0.13 * left + 1;
      pen.beginPath();
      pen.arc(x, y, size * open, 0, Math.PI * 2);
      pen.stroke();
      return;
    }
    pen.globalAlpha = form === 'dust' ? left * 0.75 : Math.min(1, left * 2.4);
    pen.fillStyle = colour;
    pen.save();
    pen.translate(x, y);
    pen.rotate(turn);
    pen.beginPath();
    if (form === 'dust') pen.arc(0, 0, size * (1.5 - left * 0.6), 0, Math.PI * 2);
    else if (form === 'star') {
      const long = size * (0.35 + 0.65 * left);
      for (let i = 0; i < 8; i++) {
        const reach = i % 2 ? long * 0.28 : long;
        pen.lineTo(Math.cos((i * Math.PI) / 4) * reach, Math.sin((i * Math.PI) / 4) * reach);
      }
    } else pen.roundRect(-size / 2, -size * 0.34, size, size * 0.68, size * 0.24);
    pen.fill();
    pen.restore();
  };

  const step = (now: number): void => {
    const past = Math.min((now - last) / 1_000, 0.034);
    last = now;
    pen.clearRect(0, 0, wide, high);
    sparks = sparks.filter((spark) => {
      spark.age += past;
      if (spark.age < 0) return true;
      if (spark.age >= spark.life) return false;
      const drag = spark.form === 'dust' ? 0.02 : spark.form === 'star' ? 0.06 : 0.45;
      spark.vx *= drag ** past;
      spark.vy = spark.vy * drag ** past + (spark.form === 'crumb' ? FALL : spark.form === 'dust' ? -26 : 90) * past;
      spark.x += spark.vx * past;
      spark.y += spark.vy * past;
      spark.turn += spark.spin * past;
      draw(spark);
      return true;
    });
    pen.globalAlpha = 1;
    frame = sparks.length > 0 ? window.requestAnimationFrame(step) : 0;
  };

  const add = (...more: Spark[]): void => {
    sparks.push(...more);
    if (sparks.length > MOST) sparks = sparks.slice(-MOST);
    if (frame) return;
    fit();
    last = performance.now();
    frame = window.requestAnimationFrame(step);
  };
  const many = (count: number, make: () => Spark): Spark[] => Array.from({ length: Math.round(count) }, make);

  return {
    crumble: (x, y, cell, kind, force, after) =>
      add(
        ...many(4 + 5 * force, () => ({
          form: 'crumb' as const,
          x: x + between(-0.3, 0.3) * cell,
          y: y + between(-0.3, 0.3) * cell,
          vx: between(-1, 1) * (170 + 190 * force),
          vy: between(-430, -120) * (0.75 + 0.5 * force),
          turn: between(0, 6),
          spin: between(-14, 14),
          size: cell * between(0.1, 0.24),
          colour: oneOf(CRUMBS[kind]),
          age: -after,
          life: between(0.55, 0.95),
        })),
        ...many(2, () => ({ form: 'dust' as const, x, y, vx: between(-90, 90), vy: between(-90, 20), turn: 0, spin: 0, size: cell * between(0.14, 0.3), colour: oneOf(SUGAR), age: -after, life: between(0.35, 0.6) })),
      ),
    puff: (x, y, cell) =>
      add(...many(3, () => ({ form: 'dust' as const, x: x + between(-0.5, 0.5) * cell, y: y + between(0.2, 0.5) * cell, vx: between(-130, 130), vy: between(-60, 0), turn: 0, spin: 0, size: cell * between(0.08, 0.2), colour: oneOf(SUGAR), age: 0, life: between(0.25, 0.45) }))),
    ring: (x, y, size, after) => add({ form: 'ring', x, y, vx: 0, vy: 0, turn: 0, spin: 0, size, colour: '#fff6d8', age: -after, life: 0.5 }),
    stars: (x, y, count, reach, after) =>
      add(
        ...many(count, () => {
          const way = between(0, Math.PI * 2);
          const speed = reach * between(2.2, 5.2);
          return { form: 'star' as const, x, y, vx: Math.cos(way) * speed, vy: Math.sin(way) * speed, turn: between(0, 3), spin: between(-5, 5), size: reach * between(0.05, 0.12), colour: oneOf(GOLD), age: -after, life: between(0.5, 1) };
        }),
      ),
    stop: () => {
      window.cancelAnimationFrame(frame);
      frame = 0;
      sparks = [];
    },
  };
}
