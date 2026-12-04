// The governorate stamps of the visual identity (public/syid-assets/icons/
// governorates/with-frame/*.svg) as path data the app draws itself, so it can
// recolour them as the web's poster themes do without an SVG renderer.
//
// The artwork is Illustrator output of one narrow kind: shapes styled by CSS
// classes with one ink (#04018c) and white, absolute M with relative
// l/h/v/c/s segments, three rotated rects and one clipped group. Anything
// else throws, so new artwork fails the export instead of drawing wrong.
//
// A path is written as SwiftUI's `Path` description (`x y m x y l … c h`),
// which `Path(String)` reads back, in the units of the stamps' viewBoxes.

import { readFileSync } from 'node:fs';

type Matrix = [number, number, number, number, number, number];
type Layer = { fill?: 'ink' | 'paper'; stroke?: true; clip?: string; d: string };
type Stamp = { width: number; height: number; layers: Layer[]; liveText?: { x: number; y: number; size: number } };

const numbers = (text: string) => (text.match(/-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? []).map(Number);
const attribute = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];

/** `translate(x y) rotate(deg)` as one matrix, applied right to left as SVG does. */
function matrix(transform: string | undefined): Matrix {
  let m: Matrix = [1, 0, 0, 1, 0, 0];
  for (const [, name, args] of (transform ?? '').matchAll(/(\w+)\(([^)]*)\)/g)) {
    const [a, b = 0, ...rest] = numbers(args);
    const cos = Math.cos((a * Math.PI) / 180);
    const sin = Math.sin((a * Math.PI) / 180);
    const next: Matrix | null =
      name === 'translate' && !rest.length
        ? [1, 0, 0, 1, a, b]
        : name === 'rotate' && numbers(args).length === 1
          ? [cos, sin, -sin, cos, 0, 0]
          : null;
    if (!next) throw new Error(`unsupported transform: ${name}(${args})`);
    m = [
      m[0] * next[0] + m[2] * next[1],
      m[1] * next[0] + m[3] * next[1],
      m[0] * next[2] + m[2] * next[3],
      m[1] * next[2] + m[3] * next[3],
      m[0] * next[4] + m[2] * next[5] + m[4],
      m[1] * next[4] + m[3] * next[5] + m[5],
    ];
  }
  return m;
}

/** An element's outline as SVG path data. */
function outline(name: string, tag: string): string {
  const n = (key: string) => Number(attribute(tag, key) ?? 0);
  switch (name) {
    case 'path':
      return attribute(tag, 'd') ?? '';
    case 'rect':
      return `M${n('x')},${n('y')}h${n('width')}v${n('height')}h${-n('width')}Z`;
    case 'line':
      return `M${n('x1')},${n('y1')}L${n('x2')},${n('y2')}`;
    case 'polyline':
    case 'polygon':
      return `M${numbers(attribute(tag, 'points') ?? '').join(' ')}${name === 'polygon' ? 'Z' : ''}`;
    case 'circle': {
      // Four arcs as cubics, the way every renderer approximates a circle.
      const [cx, cy, r] = [n('cx'), n('cy'), n('r')];
      const k = r * 0.5522847498;
      const arc = (...offsets: number[]) => `C${offsets.map((v, i) => (i % 2 ? cy : cx) + v).join(' ')}`;
      return `M${cx + r},${cy}${arc(r, k, k, r, 0, r)}${arc(-k, r, -r, k, -r, 0)}${arc(-r, -k, -k, -r, 0, -r)}${arc(k, -r, r, -k, r, 0)}Z`;
    }
    default:
      throw new Error(`unsupported element: <${name}>`);
  }
}

/** SVG path data as absolute `m`/`l`/`c`/`h` segments in the stamp's units, to one decimal. */
function describe(d: string, m: Matrix, originX: number, originY: number): string {
  const out: string[] = [];
  // Snapped to the artwork's own hundredths first, so the same outline in two files rounds the same way.
  const tenth = (value: number) => Math.round(Math.round(value * 100) / 10) / 10;
  const point = (x: number, y: number) =>
    `${tenth(m[0] * x + m[2] * y + m[4] - originX)} ${tenth(m[1] * x + m[3] * y + m[5] - originY)}`;
  let [x, y, startX, startY, controlX, controlY] = [0, 0, 0, 0, 0, 0];
  let previous = '';
  for (const [, command, args] of d.matchAll(/([a-zA-Z])([^a-zA-Z]*)/g)) {
    const values = numbers(args);
    const relative = command === command.toLowerCase();
    const upper = command.toUpperCase();
    const arity = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Z: 0 }[upper];
    if (arity === undefined || (arity ? values.length % arity !== 0 || !values.length : values.length)) {
      throw new Error(`unsupported path data: ${command}${args}`);
    }
    if (upper === 'Z') {
      out.push('h');
      [x, y] = [startX, startY];
    }
    for (let i = 0; i < values.length; i += arity) {
      const v = values.slice(i, i + arity);
      const [baseX, baseY] = relative ? [x, y] : [0, 0];
      // After a curve, S mirrors its second control point; otherwise it starts at the current point.
      const [mirrorX, mirrorY] = /[CS]/.test(previous) ? [2 * x - controlX, 2 * y - controlY] : [x, y];
      if (upper === 'M' && i === 0) {
        [x, y] = [baseX + v[0], baseY + v[1]];
        [startX, startY] = [x, y];
        out.push(`${point(x, y)} m`);
      } else if (upper === 'C' || upper === 'S') {
        const [x1, y1] = upper === 'C' ? [baseX + v[0], baseY + v[1]] : [mirrorX, mirrorY];
        [controlX, controlY] = [baseX + v[arity - 4], baseY + v[arity - 3]];
        [x, y] = [baseX + v[arity - 2], baseY + v[arity - 1]];
        out.push(`${point(x1, y1)} ${point(controlX, controlY)} ${point(x, y)} c`);
      } else {
        // M's later pairs, L, H and V are all lines.
        x = upper === 'V' ? x : baseX + v[0];
        y = upper === 'H' ? y : upper === 'V' ? baseY + v[0] : baseY + v[1];
        out.push(`${point(x, y)} l`);
      }
      previous = upper;
    }
    if (upper === 'Z') previous = upper;
  }
  return out.join(' ');
}

function stamp(file: URL): Stamp {
  const svg = readFileSync(file, 'utf8');
  const [originX, originY, width, height] = numbers(attribute(svg, 'viewBox') ?? '');

  // `.st1, .st2 { stroke: … }`: every class's declarations, merged.
  const classes: Record<string, Record<string, string>> = {};
  const css = svg.match(/<style>([\s\S]*?)<\/style>/)?.[1] ?? '';
  for (const [, selectors, body] of css.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    for (const selector of selectors.split(',')) {
      const rules = (classes[selector.trim().replace(/^\./, '')] ??= {});
      for (const [, property, value] of body.matchAll(/([\w-]+):\s*([^;]+);/g)) rules[property] = value.trim();
    }
  }
  const style = (tag: string) => classes[attribute(tag, 'class') ?? ''] ?? {};
  const paint = (value: string | undefined) => {
    if (value === 'none') return undefined;
    if (value === '#04018c') return 'ink' as const;
    if (value === '#fff') return 'paper' as const;
    throw new Error(`${file.pathname}: unsupported paint ${value}`);
  };

  const clipPaths: Record<string, string> = {};
  for (const [, id, tag] of svg.matchAll(/<clipPath id="([^"]+)">\s*(<path[^>]*>)\s*<\/clipPath>/g)) {
    clipPaths[id] = describe(outline('path', tag), matrix(undefined), originX, originY);
  }

  // One stamp spells SYRIA as live text in a font nobody has, where the others have its outline.
  // `stamps` gives it theirs, so remember where the word stands.
  const text = svg.match(
    /<text class="(\w+)" transform="translate\(([^)]*)\)"><tspan x="0" y="0">([^<]*)<\/tspan><\/text>/,
  );
  if (/<text/.test(svg) && text?.[3] !== 'SYRIA') throw new Error(`${file.pathname}: unsupported text`);
  const [textX, textY] = numbers(text?.[2] ?? '');
  const liveText = text && { x: textX - originX, y: textY - originY, size: parseFloat(classes[text[1]]['font-size']) };

  const layers: Layer[] = [];
  const clips: (string | undefined)[] = [];
  for (const [tag, closing, name] of svg.slice(svg.indexOf('</defs>')).matchAll(/<(\/?)(\w+)[^>]*>/g)) {
    if (name === 'g') {
      if (closing) clips.pop();
      else clips.push(clipPaths[style(tag)['clip-path']?.match(/#([^)]+)/)?.[1] ?? ''] ?? clips.at(-1));
      continue;
    }
    if (closing || name === 'text' || name === 'tspan') continue;
    const rules = style(tag);
    const fill = paint(rules.fill);
    const stroke = paint(rules.stroke ?? 'none') ? (true as const) : undefined;
    if (stroke && rules['stroke-width'] !== '1.6px') throw new Error(`${file.pathname}: unsupported stroke width`);
    const d = describe(outline(name, tag), matrix(attribute(tag, 'transform')), originX, originY);
    const clip = clips.at(-1);
    const last = layers.at(-1);
    // Strokes of one run draw the same whether they are one path or many. Fills are kept apart:
    // overlapping outlines in one path could cut holes in each other.
    if (last && stroke && !fill && last.stroke && !last.fill && last.clip === clip) last.d += ` ${d}`;
    else layers.push({ ...(fill && { fill }), ...(stroke && { stroke }), ...(clip && { clip }), d });
  }
  return { width, height, layers, ...(liveText && { liveText }) };
}

/**
 * Every stamp in one box, with the layers they all have (the perforated
 * frame and its paper, a third of each file) taken out and returned once.
 */
export function stamps(files: URL[]): { width: number; height: number; frame: Layer[]; stamps: { layers: Layer[] }[] } {
  const all = files.map(stamp);
  const outlined = all.find((one) => !one.liveText);
  if (!outlined) throw new Error('no stamp has SYRIA as an outline');
  for (const one of all) {
    if (!one.liveText) continue;
    // The word's five letters: the fills that stand wholly in the box of the live text.
    const { x, y, size } = one.liveText;
    const inBox = (value: number, index: number) =>
      index % 2 ? value > y - size && value < y + 2 : value > x - 2 && value < x + 4 * size;
    const word = outlined.layers.filter((layer) => layer.fill === 'ink' && !layer.stroke && numbers(layer.d).every(inBox));
    if (word.length !== 5) throw new Error(`found ${word.length} letters of SYRIA to borrow, not 5`);
    one.layers.push(...word);
  }
  const key = (layer: Layer) => JSON.stringify(layer);
  const keys = all.map((one) => new Set(one.layers.map(key)));
  const isShared = (layer: Layer) => keys.every((set) => set.has(key(layer)));
  return {
    width: Math.max(...all.map((one) => one.width)),
    height: Math.max(...all.map((one) => one.height)),
    frame: outlined.layers.filter(isShared),
    stamps: all.map((one) => ({ layers: one.layers.filter((layer) => !isShared(layer)) })),
  };
}
