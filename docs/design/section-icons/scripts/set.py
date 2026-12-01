"""Builds set.html: the section icons grouped by site group, light and dark, in the home tile markup.
Usage: python3 set.py <set.html> <icons dir>"""
import json, sys, pathlib, re

# the home tiles' look and the group tokens (light: nili, dark: nili-night)
CSS = r'''
:root{--radius:.5rem}
*{box-sizing:border-box}
body{margin:0;font-family:'IBM Plex Sans Arabic',system-ui,sans-serif}
.board{padding:16px;border-radius:12px}
.board[data-scheme=light]{--bg:50 27.3% 95.7%;--fg:232 33.3% 13.5%;--card:0 0% 100%;--muted:231 19.6% 40%;--border:49 14.7% 85.3%;--sz-node:40 91% 36%}
.board[data-scheme=dark]{--bg:233 49.1% 10.8%;--fg:233 100% 96.7%;--card:233 47.4% 14.9%;--muted:232 44.2% 74.7%;--border:232 42.4% 25.9%;--sz-node:40 87.6% 58.8%}
.board{background:hsl(var(--bg));color:hsl(var(--fg))}
[data-scheme=light] [data-group=daily]{--sz-ic-1:38 100% 30.8%;--sz-ic-2:51 47.9% 41.4%}
[data-scheme=light] [data-group=state]{--sz-ic-1:355 39.4% 50.2%;--sz-ic-2:21 53% 54.1%}
[data-scheme=light] [data-group=maps]{--sz-ic-1:179 100% 24.3%;--sz-ic-2:195 44.9% 48.4%}
[data-scheme=light] [data-group=interactive]{--sz-ic-1:84 62% 29%;--sz-ic-2:100 32% 45%}
[data-scheme=light] [data-group=community]{--sz-ic-1:286 25.6% 49%;--sz-ic-2:329 35.4% 61.2%}
[data-scheme=light] [data-group=external]{--sz-ic-1:226 9.1% 45.3%;--sz-ic-2:203 22.3% 47.5%}
[data-scheme=dark] [data-group=daily]{--sz-ic-1:33 70.9% 61%;--sz-ic-2:52 62.5% 68.6%}
[data-scheme=dark] [data-group=state]{--sz-ic-1:357 88.4% 76.3%;--sz-ic-2:23 100% 77.6%}
[data-scheme=dark] [data-group=maps]{--sz-ic-1:178 48.4% 55.9%;--sz-ic-2:195 93.3% 76.7%}
[data-scheme=dark] [data-group=interactive]{--sz-ic-1:84 50% 58%;--sz-ic-2:100 38% 68%}
[data-scheme=dark] [data-group=community]{--sz-ic-1:285 51.5% 74.1%;--sz-ic-2:329 100% 85.9%}
[data-scheme=dark] [data-group=external]{--sz-ic-1:224 15.9% 71.6%;--sz-ic-2:202 26.9% 59.2%}
.legend{display:grid;grid-template-columns:repeat(6,1fr);gap:8px;margin-bottom:14px}
.lg-item{display:flex;flex-direction:column;gap:2px;font-size:12px;padding:8px;border:1px solid hsl(var(--border));border-radius:10px;background:hsl(var(--card))}
.lg-item b{font-weight:600}.lg-item small{color:hsl(var(--muted))}
.sw{display:inline-block;width:14px;height:14px;border-radius:4px;background:hsl(var(--sz-ic-1));margin-inline-end:4px}
.sw2{background:hsl(var(--sz-ic-2))}
.style{margin-top:14px}
.style header{display:flex;align-items:baseline;gap:10px;margin-bottom:6px}
.style h3{margin:0;font-size:15px}
.style p{margin:0;font-size:11.5px;color:hsl(var(--muted))}
.tiles{display:grid;grid-template-columns:repeat(12,1fr);gap:4px;background:hsl(var(--card));border:1px solid hsl(var(--border));border-radius:14px;padding:6px}
.tile{display:flex;flex-direction:column;align-items:center;gap:6px;padding:8px 2px;border-radius:12px;text-decoration:none;color:inherit;font-size:11px;text-align:center;line-height:1.3}
.tile:hover{background:hsl(var(--border)/.5)}
.i32{width:32px;height:32px}
.bigrow{display:grid;grid-template-columns:repeat(12,1fr);gap:4px;padding:8px 6px 0}
.big{display:flex;justify-content:center}
.i64{width:52px;height:52px}
'''
out, icons_dir = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
meta = json.loads((icons_dir / 'meta.json').read_text())
css = CSS
ORDER = ['daily', 'state', 'maps', 'interactive', 'community']
NODE_AR = {'circle': 'دائرة', 'square': 'مربّع', 'diamond': 'معيّن', 'spark': 'نجمة', 'pair': 'نقطتان', 'stars': 'ثلاث نجوم', 'arrow': 'سهم'}
def svg(i, cls):
    return (icons_dir / f'{i}.svg').read_text().strip().replace('<svg ', f'<svg class="{cls}" aria-hidden="true" ', 1)
def board(scheme):
    secs = []
    for g in ORDER:
        items = [i for i in meta['icons'] if i['group'] == g]
        gm = meta['groups'][g]
        tiles = ''.join(f'<a class="tile" href="#">{svg(i["id"], "i32")}<span>{i["label"]}</span></a>' for i in items)
        big = ''.join(f'<span class="big">{svg(i["id"], "i64")}</span>' for i in items)
        secs.append(f'<section class="grp" data-group="{g}"><header><i class="sw"></i><i class="sw sw2"></i><h3>{gm["title"]}</h3>'
                    f'<small>{len(items)} · العقدة: {NODE_AR[gm["node"]]}</small></header>'
                    f'<div class="tiles">{tiles}</div><div class="bigrow">{big}</div></section>')
    return f'<div class="board" data-scheme="{scheme}">{"".join(secs)}</div>'
css += """
.grp{margin-top:10px}.grp:first-child{margin-top:0}
.grp header{display:flex;align-items:center;gap:6px;margin-bottom:6px}.grp h3{margin:0 4px 0 0;font-size:15px}
.grp small{color:hsl(var(--muted));font-size:11.5px}
.tiles,.bigrow{grid-template-columns:repeat(8,1fr)}
[data-scheme=light] .own-dk,[data-scheme=dark] .own-lt{display:none}
"""
out.write_text(f'<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>Section icons</title><style>{css}</style></head>'
               f'<body>{board("light")}<div style="height:12px"></div>{board("dark")}</body></html>')
