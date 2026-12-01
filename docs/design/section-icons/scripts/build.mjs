// Builds the section icons into <outDir>/<id>.svg plus <outDir>/meta.json. Usage: node build.mjs <outDir>
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ICONS, GROUPS } from './icons.mjs';

const C1 = 'hsl(var(--sz-ic-1))'; // group colour
const C2 = 'hsl(var(--sz-ic-2))'; // group second tone
const N = 'hsl(var(--sz-node))'; // saffron accent («العقدة»)
const R = (n) => Math.round(n * 100) / 100;

// three five-point stars in a row, the flag's
export const STAR3 = [-4, 0, 4].map((x) => 'M' + [...Array(10).keys()].map((i) => {
  const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? 0.84 : 2;
  return `${(x + r * Math.cos(a)).toFixed(2)} ${(r * Math.sin(a) + 0.15).toFixed(2)}`;
}).join('L') + 'Z').join('');

// the group's saffron mark; its shape names the group
export function nodeSvg(kind, x, y, rot = 0) {
  const t = `transform="translate(${R(x)} ${R(y)})${rot ? ` rotate(${R(rot)})` : ''}"`;
  switch (kind) {
    case 'square': return `<rect ${t} x="-2.4" y="-2.4" width="4.8" height="4.8" rx="1.36" fill="${N}"/>`;
    case 'circle': return `<circle ${t} r="2.6" fill="${N}"/>`;
    case 'diamond': return `<rect x="-2.1" y="-2.1" width="4.2" height="4.2" rx="1.1" transform="translate(${R(x)} ${R(y)}) rotate(${R(45 + rot)})" fill="${N}"/>`;
    case 'spark': return `<path ${t} d="M0-3.5C.5-.5.5-.5 3.5 0 .5.5.5.5 0 3.5-.5.5-.5.5-3.5 0-.5-.5-.5-.5 0-3.5Z" fill="${N}"/>`;
    case 'stars': return `<path ${t} d="${STAR3}" fill="${N}"/>`;
    case 'arrow': return `<path ${t} d="M-2.3 2.3 2.3-2.3M-1 -2.3H2.3V1" fill="none" stroke="${N}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
  throw new Error(`unknown node kind ${kind}`);
}

export function draw(ic) {
  const lineD = (l) => (typeof l === 'string' ? l : l.d);
  let s = ic.body ? `<path d="${ic.body}" fill="${C1}" fill-opacity=".15" stroke="${C1}" stroke-width="2"/>` : '';
  for (const p of ic.parts ?? []) s += `<path d="${p}" fill="${C2}" fill-opacity=".35" stroke="${C1}" stroke-width="2"/>`;
  for (const l of ic.lines ?? []) s += `<path d="${lineD(l)}" stroke="${C1}" stroke-width="2"/>`;
  for (const d of ic.solids ?? []) s += `<path d="${d}" fill="${C1}"/>`;
  for (const d of ic.accent ?? []) s += `<path d="${d}" fill="${N}"/>`;
  if (ic.node) s += nodeSvg(ic.nodeKind ?? GROUPS[ic.group].node, ...ic.node);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" fill="none" stroke-linecap="round" stroke-linejoin="round">${s}</svg>\n`;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const out = process.argv[2] ?? 'icons';
  mkdirSync(out, { recursive: true });
  for (const ic of ICONS) writeFileSync(join(out, `${ic.id}.svg`), draw(ic));
  writeFileSync(join(out, 'meta.json'), JSON.stringify({ groups: GROUPS, icons: ICONS.map(({ id, group, label, object }) => ({ id, group, label, object })) }, null, 1) + '\n');
  console.log('built', ICONS.length, 'icons into', out);
}
