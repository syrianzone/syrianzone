// Traces Syria's outline from public/syid-assets/materials/Blank_Syria_map.svg onto the 32 grid.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const paper = require('paper');
const { PaperOffset } = require('paperjs-offset');
paper.setup(new paper.Size(32, 32));
const src = readFileSync(process.argv[2], 'utf8');
const ds = [...src.matchAll(/<path\b[^>]*?\sd="([^"]+)"/gs)].map((m) => m[1]);
// grow each governorate a little so shared borders close, unite, then shrink back
let all = ds.map((d) => PaperOffset.offset(paper.PathItem.create(d), 60, { insert: false })).reduce((a, b) => a.unite(b, { insert: false }));
let outer = all.children ? all.children.reduce((a, b) => (Math.abs(a.area) > Math.abs(b.area) ? a : b)) : all;
outer = PaperOffset.offset(new paper.Path({ segments: outer.segments, closed: true, insert: false }), -60, { insert: false });
if (outer.children) outer = outer.children.reduce((a, b) => (Math.abs(a.area) > Math.abs(b.area) ? a : b));
const b = outer.bounds, box = +(process.argv[4] ?? 25), s = Math.min(box / b.width, box / b.height);
outer.transform(new paper.Matrix().translate(16 - (b.width * s) / 2, 16 - (b.height * s) / 2).scale(s).translate(-b.x, -b.y));
outer.simplify(+(process.argv[5] ?? 0.06));
const R = (n) => Math.round(n * 100) / 100;
writeFileSync(process.argv[3], JSON.stringify({ map: outer.pathData.replace(/-?\d+\.\d+/g, (x) => String(R(+x))), segs: outer.segments.length,
  bounds: [R(outer.bounds.x), R(outer.bounds.y), R(outer.bounds.width), R(outer.bounds.height)] }));
console.log(outer.segments.length, outer.bounds.toString());
