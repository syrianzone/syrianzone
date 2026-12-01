"""Writes the built section icons into resources/data/project-icons.json in the site's icon format.
Usage: python3 wire.py <repo root> <icons dir>   (then: node scripts/export-module-icons.mjs && npm run og:icons)"""
import json, re, colorsys, pathlib, sys
repo, icons_dir = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
meta = json.loads((icons_dir / 'meta.json').read_text())
# external and own-logo sections (news, jard, joory, recipes, flag_replacer, president) are not in the set and stay as they are
PAL = {  # (light ic-1, light ic-2, dark ic-1, dark ic-2) — the preview tokens
 'daily': ('38 100% 30.8%', '51 47.9% 41.4%', '33 70.9% 61%', '52 62.5% 68.6%'),
 'state': ('355 39.4% 50.2%', '21 53% 54.1%', '357 88.4% 76.3%', '23 100% 77.6%'),
 'maps': ('179 100% 24.3%', '195 44.9% 48.4%', '178 48.4% 55.9%', '195 93.3% 76.7%'),
 'interactive': ('84 62% 29%', '100 32% 45%', '84 50% 58%', '100 38% 68%'),
 'community': ('286 25.6% 49%', '329 35.4% 61.2%', '285 51.5% 74.1%', '329 100% 85.9%'),
}
def hexof(h):
    H, S, L = [float(x.rstrip('%')) for x in h.split()]
    r, g, b = colorsys.hls_to_rgb(H / 360, L / 100, S / 100)
    return '#%02X%02X%02X' % tuple(round(c * 255) for c in (r, g, b))
groups = {i['id']: i['group'] for i in meta['icons']}
data = json.load(open(repo / 'resources/data/project-icons.json'))
tokens = set()
done = []
for iid in groups:
    l1, l2, d1, d2 = [hexof(x) for x in PAL[groups[iid]]]
    svg = (icons_dir / f'{iid}.svg').read_text()
    inner = svg[svg.index('>') + 1: svg.rindex('</svg>')]
    def paint(m):
        tag, attrs = m.group(1), m.group(2)
        fill = re.search(r'\sfill="([^"]*)"', attrs); fo = re.search(r'\sfill-opacity="([^"]*)"', attrs)
        stroke = re.search(r'\sstroke="([^"]*)"', attrs)
        cls = []
        op = f"/{round(float(fo.group(1)) * 100)}" if fo else ''
        if fill and 'sz-ic-1' in fill.group(1): cls += [f'fill-[{l1}]{op}', f'dark:fill-[{d1}]{op}']
        if fill and 'sz-ic-2' in fill.group(1): cls += [f'fill-[{l2}]{op}', f'dark:fill-[{d2}]{op}']
        if stroke and 'sz-ic-1' in stroke.group(1): cls += [f'stroke-[{l1}]', f'dark:stroke-[{d1}]']
        if not cls: return m.group(0)
        tokens.update(cls)
        attrs = re.sub(r'\s(fill|fill-opacity|stroke)="[^"]*"', '', attrs)
        if 'fill-' not in ' '.join(cls) and tag != 'g': attrs += ' fill="none"'
        return f'<{tag}{attrs} class="{" ".join(cls)}"'
    body = re.sub(r'<(path|circle|rect|g)\b([^>]*?)(?=/?>)', paint, inner)
    data['icons'][iid] = {'viewBox': '0 0 32 32', 'body': f'<g stroke-linecap="round" stroke-linejoin="round">{body}</g>'}
    done.append(iid)
(repo / 'resources/data/project-icons.json').write_text(json.dumps(data, ensure_ascii=False, indent=1) + '\n')
# every class token still used by any drawing, for Tailwind's scan list
used = []
for v in data['icons'].values():
    for m in re.finditer(r'class="([^"]*)"', v.get('body', '')):
        for t in m.group(1).split():
            if t not in used: used.append(t)
tsx = repo / 'resources/js/Components/Icons/ProjectIcons.tsx'
tsx.write_text(re.sub(r"(export const PROJECT_ICON_PAINT_TOKENS =\n    ')[^']*(';)", lambda m: m.group(1) + ' '.join(used) + m.group(2), tsx.read_text()))
print(len(done), 'icons:', ' '.join(done)); print(len(used), 'paint tokens')
