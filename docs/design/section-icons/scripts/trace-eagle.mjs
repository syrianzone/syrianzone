// Traces the identity eagle from public/syid-assets/materials/logo.ai.svg onto the 32 grid.
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const paper = require('paper');
paper.setup(new paper.Size(32, 32));
const src = readFileSync(process.argv[2], 'utf8');
const get = (id) => {
  const blocks = src.split('<path').slice(1).map((x) => x.slice(0, x.indexOf('>')));
  const m = blocks.find((x) => x.includes(`id="${id}"`));
  const d = m.match(/\sd="([^"]+)"/)[1];
  const t = m.match(/transform="matrix\(([^)]+)\)"/)[1].split(',').map(Number);
  const p = paper.PathItem.create(d); p.transform(new paper.Matrix(...t)); return p;
};
const eagle = get('path1'), stars = ['path3', 'path7', 'path5'].map(get);
const all = [eagle, ...stars].reduce((a, b) => a.unite(b, { insert: false }));
const b = all.bounds, s = 25 / b.width;
const m = new paper.Matrix().translate(3.5, 16 - (b.height * s) / 2 + 0.5).scale(s).translate(-b.x, -b.y);
const R = (n) => Math.round(n * 100) / 100;
const out = (p) => { p.transform(m); return p.pathData.replace(/-?\d+\.\d+/g, (x) => String(R(+x))); };
const big = stars.map((p) => { p.transform(m); p.scale(1.4, p.bounds.center); p.translate([0, -0.6]); return p.pathData.replace(/-?\d+\.\d+/g, (x) => String(R(+x))); });
writeFileSync(process.argv[3], JSON.stringify({ eagle: out(eagle), stars: big }));
console.log(R(b.width * s), R(b.height * s));
