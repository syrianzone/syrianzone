// Something everybody knows of each governorate, at the end of its street. Drawn in a box 200 wide and 100 high whose
// lower edge is the horizon.

import type { CityId } from './cities';

/** Numbers up to 1 that are the same every time. */
export const scatter = (n: number): number => {
  const x = Math.sin(n * 91.7) * 43758.5;
  return x - Math.floor(x);
};

const f1 = (n: number): number => Math.round(n * 10) / 10;
const many = (count: number, draw: (i: number) => string): string => Array.from({ length: count }, (_, i) => draw(i)).join('');
const box = (x: number, y: number, w: number, h: number): string => `M${x} ${y}h${w}v${h}h-${w}z`;
const dome = (x: number, w: number, y = 100, h = w * 0.62): string =>
  `M${f1(x - w / 2)} ${y}v-${f1(h * 0.18)}c-${f1(w * 0.1)}-${f1(h * 0.7)} ${f1(w * 0.3)}-${f1(h * 0.7)} ${f1(w / 2)}-${f1(h)}c${f1(w * 0.2)} ${f1(h * 0.3)} ${f1(w * 0.6)} ${f1(h * 0.3)} ${f1(w / 2)} ${f1(h)}v${f1(h * 0.18)}z`;
const minaret = (x: number, top: number, w = 5, base = 100): string =>
  `M${x - w / 2} ${base}V${top + 14}h-${f1(w * 0.3)}v-3h${f1(w * 0.3)}V${top + 5}L${x} ${top - 6}l${w / 2} 11v6h${f1(w * 0.3)}v3h-${f1(w * 0.3)}V${base}z`;
const arches = (x: number, y: number, n: number, w: number, h: number): string =>
  many(n, (i) => `M${f1(x + i * w + w * 0.16)} ${y}v-${f1(h * 0.55)}a${f1(w * 0.34)} ${f1(w * 0.34)} 0 0 1 ${f1(w * 0.68)} 0v${f1(h * 0.55)}z`);
const tree = (x: number, y: number, r: number): string =>
  `M${x} ${y}m-${r} 0a${r} ${f1(r * 0.85)} 0 1 0 ${r * 2} 0a${r} ${f1(r * 0.85)} 0 1 0-${r * 2} 0`;
const trees = (r: number, ...places: [x: number, y: number][]): string => places.map(([x, y]) => tree(x, y, r)).join('');
const palm = (x: number, y: number, h: number): string =>
  `M${x} ${y}c1-${f1(h * 0.4)} 3-${f1(h * 0.7)} 6-${h}h2c-2 ${f1(h * 0.4)}-4 ${f1(h * 0.7)}-5 ${h}zM${x + 7} ${y - h}c-9-6-15-2-18 5 6-3 12-4 18-3-6 2-9 6-9 12 4-5 7-8 10-10 3 2 6 5 9 10 1-6-3-10-8-12 6-1 11 0 17 4-2-8-10-11-19-6z`;
const boat = (x: number, y: number, s: number): string =>
  `M${x} ${y}h${18 * s}l-${4 * s} ${5 * s}h-${10 * s}zM${x + 8 * s} ${y - 1}v-${16 * s}l${9 * s} ${14 * s}zM${x + 7 * s} ${y - 1}v-${13 * s}l-${6 * s} ${11 * s}z`;
const hills = (y: number, ...tops: number[]): string =>
  `M0 100V${y}${tops.map((top, i) => `Q${f1((i + 0.5) * (200 / tops.length))} ${top} ${f1((i + 1) * (200 / tops.length))} ${y}`).join('')}V100z`;
const dots = (n: number, x0: number, x1: number, y0: number, y1: number): string =>
  many(n, (i) => box(f1(x0 + ((i * 37.7) % (x1 - x0))), f1(y0 + ((i * 17.3) % (y1 - y0))), 2, 2.4));
/** The ropes of the bridge of Deir ez-Zor, hanging between its towers. */
const ropes = (): string =>
  many(13, (i) => {
    const y = 30 + Math.sin((i / 12) * Math.PI) * 29;
    return box(f1(62 + (i / 12) * 76), f1(y), 0.9, f1(80 - y));
  });

type Layer = readonly [fill: string, path: string];

const LANDMARKS: Record<CityId, readonly Layer[]> = {
  // Qasioun and the lights on it, and the Umayyad mosque.
  damascus: [
    ['#7d8a77', 'M0 100V78C30 44 60 26 92 30S150 48 200 74v26z'],
    ['#cfc7a8', dots(46, 6, 190, 66, 92)],
    ['#e9d3a4', `${box(40, 82, 120, 18)}M78 82l22-14 22 14z`],
    ['#8c98a6', dome(100, 34, 80, 24)],
    ['#e2c48d', minaret(48, 40, 9) + minaret(152, 40, 9) + minaret(126, 46, 7, 84)],
    ['#8a6b45', arches(44, 100, 8, 14, 14)],
  ],
  // The Ghouta in blossom under the snow of the mountains.
  'rif-dimashq': [
    ['#b9c3cf', 'M0 100V74L46 40l16 12 26-28 34 36 22-10 56 40v10z'],
    ['#fff', 'M46 40l-14 11 9-1 6 5 8-6 7 3zM88 24L70 43l9-3 7 7 8-7 12 6z'],
    ['#9fb67b', hills(86, 78, 80, 76)],
    ['#f6c6d6', trees(10, [16, 88], [40, 92], [66, 88], [94, 93], [122, 88], [150, 92], [178, 88])],
    ['#fbe6ee', trees(4, [13, 85], [37, 89], [63, 85], [91, 90], [119, 85], [147, 89], [175, 85])],
  ],
  // The citadel.
  aleppo: [
    ['#b99a6b', 'M14 100C44 88 52 62 58 48h84c6 14 14 40 44 52z'],
    ['#d9b983', 'M56 50V38h6v-5h6v5h10v-8h12v8h16v-6h12v6h12v-8h12v14h4v12z'],
    ['#7f6440', arches(66, 50, 6, 11, 7)],
    ['#e8cc98', `M96 100V70h16v30zM60 100l40-24v10l-24 14z${minaret(122, 14, 5, 40)}`],
    ['#7f6440', `${arches(97, 86, 1, 14, 14)}M66 97l8-5v5zM78 92l9-6v7z`],
  ],
  // The mosque of Khalid ibn al-Walid.
  homs: [
    ['#a9b7c6', hills(90, 82, 84)],
    ['#f1efe8', box(46, 72, 108, 28)],
    ['#c9d2da', dome(100, 34, 74, 30) + dome(70, 20, 74, 17) + dome(130, 20, 74, 17) + dome(52, 11, 74, 10) + dome(148, 11, 74, 10)],
    ['#fffdf6', minaret(36, 12, 6) + minaret(164, 12, 6)],
    ['#4a4a52', arches(50, 100, 7, 14, 20) + box(46, 78, 108, 3) + box(46, 72, 108, 2)],
  ],
  // The aqueduct over the Orontes. Its waterwheel is drawn turning, by `noria`.
  hama: [
    ['#8fb06c', hills(84, 72, 76, 70)],
    ['#c9ac7c', box(0, 70, 78, 7) + arches(0, 100, 5, 15, 0) + box(0, 77, 4, 23) + box(18, 77, 5, 23) + box(37, 77, 5, 23) + box(56, 77, 5, 23)],
    ['#5fa8b8', box(0, 95, 200, 5)],
  ],
  // The sea, a ship and palms.
  latakia: [
    ['#2f8fb5', box(0, 72, 200, 28)],
    ['#8fd0e0', box(20, 78, 26, 1.6) + box(74, 84, 40, 1.8) + box(130, 77, 30, 1.6) + box(150, 90, 34, 2)],
    ['#d84b3f', 'M62 72l4 7h44l6-7z'],
    ['#fffdf6', box(74, 62, 26, 10) + box(80, 54, 10, 8)],
    ['#3f7d4a', palm(18, 100, 52) + palm(176, 100, 62) + palm(150, 100, 40)],
    ['#e8d6a8', 'M0 100v-6c40-5 160-5 200 0v6z'],
  ],
  // Arwad, and its boats.
  tartous: [
    ['#2a86a8', box(0, 70, 200, 30)],
    ['#d9bd8a', 'M58 70v-8h8v-5h10v3h8v-8h12v5h14v-7h9v6h12v6h9v8z'],
    ['#8d7147', dots(12, 64, 132, 58, 68)],
    ['#9bd6e4', box(12, 78, 34, 1.6) + box(86, 82, 44, 1.8) + box(146, 76, 34, 1.6)],
    ['#fffdf6', boat(20, 86, 1.5) + boat(146, 90, 1.7)],
    ['#e8d6a8', 'M0 100v-4c40-3 160-3 200 0v4z'],
  ],
  // The clock tower among the olives.
  idlib: [
    ['#c9a878', hills(74, 56, 60, 52)],
    ['#b28f62', hills(86, 74, 78, 72)],
    ['#e9dcc0', 'M94 86V38l7-9 7 9v48z'],
    ['#fffdf6', 'M101 47m-5 0a5 5 0 1 0 10 0a5 5 0 1 0-10 0'],
    ['#4a3a26', 'M100.5 43.5h1.2v3.5h2.5v1.2h-3.7z'],
    ['#6f8a4a', trees(11, [12, 88], [32, 92], [54, 87], [76, 93], [124, 93], [146, 87], [168, 92], [190, 88])],
    ['#8fa866', trees(4.5, [9, 85], [29, 89], [51, 84], [73, 90], [121, 90], [143, 84], [165, 89], [187, 85])],
  ],
  // The hanging bridge over the Euphrates.
  'deir-ezzor': [
    ['#d8b983', hills(82, 76, 78)],
    ['#4f9db0', box(0, 86, 200, 14)],
    ['#6f8f55', box(0, 82, 200, 4)],
    ['#e9e2d2', 'M58 100V30h8v70zM134 100V30h8v70zM0 80h200v4H0z'],
    ['#8a8a92', `M0 78C30 66 48 46 62 30c22 40 54 40 76 0 14 16 32 36 62 48v2c-32-12-50-30-62-46-22 38-54 38-76 0C50 50 32 68 0 80z${ropes()}`],
  ],
  // The gate of Baghdad and the old wall.
  raqqa: [
    ['#dcbf8c', hills(90, 86, 84)],
    ['#b27a4a', 'M20 100V52h16v-4h14v4h18v48zM68 100V34h64v66zM132 100V56h20v5h14v39z'],
    ['#7a4a2a', `M84 100V66c0-10 8-18 16-22 8 4 16 12 16 22v34z${arches(24, 74, 3, 14, 14)}${arches(136, 80, 2, 14, 12)}${arches(70, 44, 6, 10, 6)}`],
    ['#d59a62', box(68, 34, 64, 3) + box(20, 52, 48, 2.5) + box(132, 56, 20, 2.5)],
  ],
  // Grain silos over the wheat.
  hasakah: [
    ['#a8a884', 'M0 100V78q40-24 74-16t60-8q34-8 66 22v24z'],
    ['#d9d2c0', box(30, 48, 13, 40) + box(44, 48, 13, 40) + box(58, 48, 13, 40)],
    ['#b9b09a', dome(36.5, 13, 49, 6) + dome(50.5, 13, 49, 6) + dome(64.5, 13, 49, 6)],
    ['#f0bf45', hills(86, 80, 82, 78)],
    ['#d89a24', many(30, (i) => `M${4 + i * 6.6} 100l1.5-${12 + ((i * 7) % 6)}l1.5 ${12 + ((i * 7) % 6)}z`)],
  ],
  // The Roman theatre of Bosra.
  daraa: [
    ['#b7a46e', hills(86, 80, 78)],
    ['#4d4a50', 'M16 100V62h20v-6h128v6h20v38z'],
    ['#8c8790', box(36, 60, 128, 2.5) + many(15, (i) => box(40 + i * 8.4, 64, 2.6, 18)) + box(36, 82, 128, 2.5)],
    ['#26232b', arches(42, 100, 9, 13, 16)],
    ['#6a666e', box(20, 70, 10, 30) + box(170, 70, 10, 30)],
  ],
  // Black columns and vines.
  suwayda: [
    ['#8b8f86', 'M0 100V82L34 50h12l26 24 26-34h16l30 36 24-16 32 26v14z'],
    ['#5a5660', `${box(66, 92, 68, 8)}${[70, 84, 98, 112, 126].map((x) => box(x, 56, 4, 36) + box(x - 1.5, 54, 7, 3)).join('')}M66 54V47h38v7z`],
    ['#6f9a4a', trees(9, [8, 92], [26, 95], [44, 91], [152, 92], [172, 95], [192, 91])],
    ['#6a3a7c', trees(2.4, [5, 95], [11, 96], [24, 98], [42, 95], [48, 96], [150, 96], [156, 95], [171, 98], [189, 95])],
  ],
  // Mount Hermon over the Golan in spring.
  quneitra: [
    ['#93a5b8', 'M0 100V70C36 62 52 34 84 26s50 14 66 26 32 16 50 18v30z'],
    ['#fff', 'M84 26c-16 3-25 15-36 28l8-3 7 7 9-9 9 9 10-10 9 8 9-9 9 8 8-7 6 5c-13-11-27-30-48-27z'],
    ['#8fb764', hills(84, 74, 78, 72)],
    ['#b7d487', hills(94, 88, 90, 86, 90)],
    ['#d8352f', dots(22, 6, 194, 90, 98)],
  ],
};

const shapes = new Map<CityId, readonly (readonly [string, Path2D])[]>();

/** Draws a city's landmark: its middle at `x`, the horizon at `y`, `w` pixels wide. */
export function landmark(c: CanvasRenderingContext2D, id: CityId, x: number, y: number, w: number, time = 0): void {
  const layers = shapes.get(id) ?? LANDMARKS[id].map(([fill, path]) => [fill, new Path2D(path)] as const);
  shapes.set(id, layers);
  const k = w / 200;
  c.save();
  c.translate(x - w / 2, y - 100 * k);
  c.scale(k, k);
  for (const [fill, path] of layers) {
    c.fillStyle = fill;
    c.fill(path);
  }
  if (id === 'hama') noria(c, 122, 58, 40, time);
  c.restore();
}

/** The waterwheel of Hama. */
function noria(c: CanvasRenderingContext2D, x: number, y: number, r: number, time: number): void {
  c.save();
  c.translate(x, y);
  c.fillStyle = '#c9ac7c';
  c.beginPath();
  c.moveTo(-r * 0.75, 42);
  c.lineTo(-6, -2);
  c.lineTo(6, -2);
  c.lineTo(r * 0.75, 42);
  c.fill();
  c.rotate(time * 0.6);
  c.strokeStyle = '#5b3a20';
  c.lineWidth = 3;
  for (const ring of [r, r * 0.84, r * 0.4]) {
    c.beginPath();
    c.arc(0, 0, ring, 0, 7);
    c.stroke();
  }
  c.lineWidth = 2;
  c.fillStyle = '#7a4d2a';
  for (let i = 0; i < 12; i++) {
    const turn = (i / 12) * Math.PI * 2;
    c.beginPath();
    c.moveTo(0, 0);
    c.lineTo(Math.cos(turn) * r, Math.sin(turn) * r);
    c.stroke();
    c.fillRect(Math.cos(turn) * r - 3, Math.sin(turn) * r - 3, 6, 6);
  }
  c.restore();
}
