// Measures each icon: bounds (live area 2.5–29.5 with the stroke), ink area, and the 0.9-unit clear space around
// the saffron mark. Usage: node check.mjs
import { createRequire } from 'node:module';
import { ICONS, GROUPS } from './icons.mjs';
import { STAR3 } from './build.mjs';
const require = createRequire(import.meta.url);
const paper = require('paper'); const { PaperOffset } = require('paperjs-offset');
paper.setup(new paper.Size(32, 32));
const P = (d) => paper.PathItem.create(d);
const ol = (d, h = 1) => PaperOffset.offsetStroke(P(d), h, { cap: 'round', join: 'round', insert: false });
const uni = (a) => a.reduce((x, y) => (x ? x.unite(y, { insert: false }) : y), null);
function mark(kind, x, y, rot = 0) {
  let it;
  switch (kind) {
    case 'square': it = new paper.Path.Rectangle({ point: [-2.4, -2.4], size: [4.8, 4.8], radius: 1.36, insert: false }); break;
    case 'circle': it = new paper.Path.Circle({ center: [0, 0], radius: 2.6, insert: false }); break;
    case 'diamond': it = new paper.Path.Rectangle({ point: [-2.1, -2.1], size: [4.2, 4.2], radius: 1.1, insert: false }); it.rotate(45, [0, 0]); break;
    case 'spark': it = P('M0-3.5C.5-.5.5-.5 3.5 0 .5.5.5.5 0 3.5-.5.5-.5.5-3.5 0-.5-.5-.5-.5 0-3.5Z'); break;
    case 'stars': it = P(STAR3); break;
  }
  if (rot) it.rotate(rot, [0, 0]);
  it.translate([x, y]); return it;
}
for (const ic of ICONS) {
  const ds = [ic.body, ...(ic.parts ?? []), ...(ic.lines ?? []).map((l) => (typeof l === 'string' ? l : l.d))].filter(Boolean);
  const solids = (ic.solids ?? []).map(P);
  const ink = uni([...ds.map((d) => ol(d)), ...solids]);
  const n = ic.node ? mark(ic.nodeKind ?? GROUPS[ic.group].node, ...ic.node) : uni(ic.accent.map(P));
  const b = ink.unite(n, { insert: false }).bounds;
  // artwork whose accent replaces the mark (syid's stars) has no clear-space rule
  const hit = !ic.node ? 0 : Math.abs(PaperOffset.offset(n.clone({ insert: false }), 0.9, { insert: false }).intersect(ink, { insert: false }).area);
  const out = b.left < 2.49 || b.top < 2.49 || b.right > 29.51 || b.bottom > 29.51;
  console.log(ic.id.padEnd(14), `${b.width.toFixed(1)}×${b.height.toFixed(1)}`.padEnd(11), `ink ${Math.abs(ink.area).toFixed(0)}`.padEnd(9),
    hit > 0.05 ? `tight mark ${hit.toFixed(2)}` : '', out ? 'OUT' : '');
}
