#!/usr/bin/env python3
"""Builds the land of /liberation: the relief picture and the hour each point of Syria changed hands.

Reads  resources/data/atlas-map.json, atlas-towns.json, storage/app/seed_data/liberation/*, resources/data/liberation-calendar.json
       and open elevation tiles (AWS Terrain Tiles, Terrarium encoding; cached in --cache).
Writes public/assets/liberation/land.webp (relief: four stacked grey pictures) and hours.bin (gzip: three Int16 grids, three byte grids),
       resources/data/liberation-places.json (the names the map can show).

    python3 -m venv .venv && .venv/bin/pip install numpy scipy pillow certifi
    .venv/bin/python scripts/liberation/build_land.py --cache /tmp/terrain
"""
import argparse, csv, gzip, io, json, math, re, ssl, urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from pathlib import Path

import certifi
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from scipy.interpolate import RBFInterpolator
from scipy.spatial import cKDTree

ROOT = Path(__file__).resolve().parents[2]
SEED = ROOT / 'storage/app/seed_data/liberation'
OUT = ROOT / 'public/assets/liberation'
MAP = json.loads((ROOT / 'resources/data/atlas-map.json').read_text())
CAL = json.loads((ROOT / 'resources/data/liberation-calendar.json').read_text())
P = MAP['projection']
BOX = CAL['box']  # drawing units: x, y, w, h
CELL = CAL['cell']  # drawing units per cell of the hours grid
TILES = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'
TRUST = ssl.create_default_context(cafile=certifi.where())


def xy(lon, lat):
    return (np.asarray(lon) - P['minLon']) * P['kx'] * P['scale'], (P['maxLat'] - np.asarray(lat)) * P['scale']


def lonlat(x, y):
    return np.asarray(x) / (P['kx'] * P['scale']) + P['minLon'], P['maxLat'] - np.asarray(y) / P['scale']


def hours(when):
    return (datetime.fromisoformat(when) - datetime(2024, 11, 27)).total_seconds() / 3600


MARKS = [(hours(day), at) for day, at in CAL['marks']]


def story(when):
    """A date's place on the story's own clock: hours during the twelve days, then a faster count."""
    return float(np.interp(hours(when), [m[0] for m in MARKS], [m[1] for m in MARKS]))


# ---- relief ---------------------------------------------------------------

def elevation(zoom, cache, xs, ys):
    k = 2**zoom
    lon, lat = lonlat(xs, ys)
    px = ((lon + 180) / 360 * k) * 256
    py = ((1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * k) * 256
    x0, x1, y0, y1 = int(px.min() // 256), int(px.max() // 256), int(py.min() // 256), int(py.max() // 256)
    grid = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256), np.float32)

    def tile(at):
        x, y = at
        file = cache / f'{zoom}-{x}-{y}.png'
        if not file.exists():
            file.write_bytes(urllib.request.urlopen(TILES.format(z=zoom, x=x, y=y), timeout=30, context=TRUST).read())
        a = np.asarray(Image.open(io.BytesIO(file.read_bytes())).convert('RGB')).astype(np.float32)
        return x, y, a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768

    with ThreadPoolExecutor(8) as pool:
        for x, y, a in pool.map(tile, [(x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]):
            grid[(y - y0) * 256:(y - y0 + 1) * 256, (x - x0) * 256:(x - x0 + 1) * 256] = a
    yy, xx = np.meshgrid(py - y0 * 256 - 0.5, px - x0 * 256 - 0.5, indexing='ij')
    return nd.map_coordinates(grid, [yy, xx], order=1, mode='nearest')


def path_points(d):
    """The points of the atlas outline: relative moves and lines, as build-geometry.mjs writes them."""
    rings, at, ring = [], np.zeros(2), []
    for cmd, body in re.findall(r'([MmLlHhVvZz])([^MmLlHhVvZz]*)', d):
        n = [float(v) for v in re.findall(r'-?\d*\.?\d+', body)]
        if cmd in 'Mm':
            if ring: rings.append(np.array(ring))
            at = np.array(n[:2]) if cmd == 'M' else at + n[:2]
            ring = [at.copy()]
            n, cmd = n[2:], 'l' if cmd == 'm' else 'L'
        if cmd in 'Ll':
            for i in range(0, len(n), 2):
                at = np.array(n[i:i + 2]) if cmd == 'L' else at + n[i:i + 2]
                ring.append(at.copy())
    if ring: rings.append(np.array(ring))
    return rings


def mask(rings, w, h, over=4):
    im = Image.new('L', (w * over, h * over))
    d = ImageDraw.Draw(im)
    for r in rings:
        d.polygon([((x - BOX[0]) / BOX[2] * w * over, (y - BOX[1]) / BOX[3] * h * over) for x, y in r], fill=255)
    return np.asarray(im.resize((w, h), Image.BOX)).astype(np.float32) / 255


def relief(cache, width):
    w, h = width, round(width * BOX[3] / BOX[2])
    xs = BOX[0] + (np.arange(w) + 0.5) * BOX[2] / w
    ys = BOX[1] + (np.arange(h) + 0.5) * BOX[3] / h
    z = np.maximum(elevation(9, cache, xs, ys), -5)
    km = BOX[2] / w * 111.32 / P['scale']
    inside = mask(path_points(MAP['outline']), w, h)
    keep = nd.gaussian_filter((nd.maximum_filter(inside, 9) > 0).astype(np.float32), 2)
    soft = nd.gaussian_filter(z, 0.6)
    gy, gx = np.gradient(soft / 1000, km)
    # Steep land is held back and flat land pushed out, so the plains are not blank.
    bend = lambda g: np.sign(g) * np.abs(g) ** 0.72
    nx, ny = (0.5 - bend(g) * 0.62 * keep for g in (gx, gy))
    # How open each point is to the sky, from the land's height over its surroundings at three widths.
    open_ = sum(np.clip((soft - nd.gaussian_filter(soft, s)) / (s * km * 1000) * 9, -1, 1) for s in (4, 12, 36)) / 3
    high = np.sqrt(np.clip(z, 0, 2814) / 2814)
    sheet = np.vstack([np.clip(nx, 0, 1), np.clip(ny, 0, 1), np.clip(0.5 + open_ * 0.5 * keep, 0, 1), high * keep])
    return Image.fromarray((sheet * 255 + 0.5).astype('uint8')), high


# ---- hours ----------------------------------------------------------------

def read(name):
    with open(SEED / name) as f:
        return list(csv.DictReader(line for line in f if not line.startswith('#')))


def vote(points, sides, cells, near=7):
    """The share of the nearest places that are on a side, closer ones counting more."""
    d, i = cKDTree(points).query(cells, k=near)
    w = 1 / (d + 1.2) ** 2
    return (w * sides[i]).sum(1) / w.sum(1)


def reach(level):
    """How many cells each point lies outside (+) or inside (-) the level's zero line, finer than a cell."""
    fine = nd.zoom(level, 5, order=1, grid_mode=True, mode='nearest') > 0
    out = nd.distance_transform_edt(~fine) - nd.distance_transform_edt(fine)
    return nd.gaussian_filter(out, 5)[2::5, 2::5] / 5


def ramp(outside, inner, outer, width=2.2):
    """Two sets of hours that meet along a line, without the steps of the grid."""
    return inner + (outer - inner) * np.clip(outside / width, 0, 1)


def spread(points, values, cells, near=8, power=2.2):
    d, i = cKDTree(points).query(cells, k=min(near, len(points)))
    w = 1 / (d + 1.0) ** power
    return (w * values[i]).sum(1) / w.sum(1)


def times():
    w, h = round(BOX[2] / CELL), round(BOX[3] / CELL)
    xs, ys = BOX[0] + (np.arange(w) + 0.5) * CELL, BOX[1] + (np.arange(h) + 0.5) * CELL
    gx, gy = np.meshgrid(xs, ys)
    cells = np.column_stack([gx.ravel(), gy.ravel()])
    shape = lambda a, blur=1.1: nd.gaussian_filter(a.reshape(h, w), blur)

    codes = {t[0]: (t[4] / 10, t[5] / 10) for t in json.loads((ROOT / 'resources/data/atlas-towns.json').read_text())['towns']}
    freed = read('freed-places.csv')
    at = np.array([codes[r['place']] if '/' not in r['place'] else xy(*map(float, r['place'].split('/'))) for r in freed], float)
    t = np.array([story(r['when']) for r in freed])

    control = read('control-map.csv')
    pos = lambda rows: np.column_stack(xy([float(r['lon']) for r in rows], [float(r['lat']) for r in rows]))
    eve = [r for r in control if r['on'] == '2024-11-26']
    p = pos(eve)
    lat = np.array([float(r['lat']) for r in eve])
    side = np.array([r['side'] for r in eve])
    later = np.array([r['changed'] for r in eve])
    side[(side == 'R') & (later == '2024-12-10') & (lat > 36.4)] = 'K'  # around Ayn al-Arab: held by the SDF all along
    opposition, sdf = shape(vote(p, side == 'O', cells)), shape(vote(p, side == 'K', cells))
    # The 55 km zone around al-Tanf was a radius on paper; its edge on the ground is drawn uneven.
    wave = np.arctan2(gy - xy(38.618, 33.506)[1], gx - xy(38.618, 33.506)[0])
    radius = 1 + 0.07 * np.sin(wave * 5 + 1) + 0.05 * np.sin(wave * 11) + 0.03 * np.sin(wave * 19 + 2)
    tanf = np.hypot(gx - xy(38.618, 33.506)[0], gy - xy(38.618, 33.506)[1]) - 52 * P['scale'] / 111.32 * radius
    held = np.maximum(opposition - 0.5, np.clip(-tanf / 20, -0.5, 0.5))

    # The first morning starts at the line itself, west of Aleppo, and at the line west of Saraqib a day later.
    line = p[side == 'O']
    d, _ = cKDTree(p[side == 'R']).query(line)
    lon, la = lonlat(line[:, 0], line[:, 1])
    west = (d < 7) & (lon > 36.8) & (la > 36.08) & (la < 36.4)
    east = (d < 7) & (lon > 36.66) & (la > 35.72) & (la < 35.95)
    at = np.vstack([at, line[west], line[east]])
    t = np.concatenate([t, np.full(west.sum(), 6.7), np.full(east.sum(), 29.0)])
    _, once = np.unique(at.round(1), axis=0, return_index=True)
    fall = RBFInterpolator(at[once], t[once], neighbors=28, kernel='linear', smoothing=0.6)(cells).reshape(h, w)
    fall = nd.gaussian_filter(np.clip(fall, 6.7, story('2024-12-11T12:00')), 0.8)
    line_ = reach(held)
    regime_end = np.where(line_ < 0, np.clip(line_ * 16, -40, 0), ramp(line_, 0, fall))

    # The SDF: where it was on the eve, where it still was a year later, and when each part joined the state.
    rest = [r for r in control if r['on'] == '2025-12-31']
    q = pos(rest)
    stay = np.vstack([q, p[side != 'K'], p[(side == 'K') & (later != '')]])
    still = np.concatenate([np.ones(len(q)), np.zeros(len(stay) - len(q))])
    near, _ = cKDTree(q).query(stay[len(q):])
    still, stay = np.concatenate([still[:len(q)], still[len(q):][near > 0.4]]), np.vstack([q, stay[len(q):][near > 0.4]])
    year = shape(vote(stay, still, cells))
    joined = {'2026-01-17': '2026-01-17T12:00', '2026-01-18': '2026-01-18T14:00', '2026-01-19': '2026-01-19T10:00', '2026-01-20': '2026-01-20T10:00'}
    dates = np.array([story(joined.get(r['changed'], (r['changed'] or '2026-02-03') + 'T12:00')) for r in rest])
    blank = np.array([r['changed'] == '' for r in rest])
    dates[blank & (q[:, 0] < xy(39.2, 36)[0])] = story('2026-02-27T12:00')
    sdf_end = nd.gaussian_filter(spread(q, dates, cells).reshape(h, w), 1.2)
    left = (side == 'K') & (later != '')
    lost = np.array([story({'2024-12-02': '2024-12-01T21:00', '2024-12-05': '2024-12-04T12:00'}.get(v, '2024-12-09T14:00')) for v in later[left]])
    sdf_lost = nd.gaussian_filter(spread(p[left], lost, cells, 4).reshape(h, w), 1)
    end = ramp(reach(year - 0.5), sdf_end, sdf_lost)

    took = np.isin(side, ['R']) & (later != '')
    when = np.array([story({'2024-11-30': '2024-11-30T09:00', '2024-12-05': '2024-12-04T10:00', '2024-12-06': '2024-12-05T18:00', '2024-12-08': '2024-12-07T06:00'}.get(v, '2024-12-07T12:00')) for v in later[took]])
    came = nd.gaussian_filter(spread(p[took], when, cells, 4).reshape(h, w), 1.2)
    never = 700
    later_ = ramp(reach(year - 0.5), came, never)
    # The west bank from Deir ez-Zor to Al-Bukamal: four days with the SDF.
    river = np.array([xy(*c) for c in [(40.02, 35.42), (40.14, 35.33), (40.3, 35.12), (40.43, 35.02), (40.6, 34.8), (40.92, 34.45), (41.0, 34.4)]], float)
    dense = np.vstack([np.linspace(a, b, 40) for a, b in zip(river, river[1:])])
    bank = reach(11 - cKDTree(dense).query(cells)[0].reshape(h, w))
    short = (bank < 2.2) & (year <= 0.5)
    later_ = np.where(year > 0.5, later_, np.minimum(later_, ramp(bank, story('2024-12-06T16:00'), never)))
    end = np.where(short, np.maximum(fall, story('2024-12-10T12:00')), end)
    line_ = reach(sdf - 0.5)
    start = np.where(line_ < 0, np.clip(line_ * 16, -40, 0), ramp(line_, 0, later_))
    # Under the SDF's hold the regime's hour no longer matters, but it must have passed when that hold ends.
    regime_end = np.where((sdf > 0.5) & (year <= 0.5), np.minimum(regime_end, sdf_lost), regime_end)

    zones = np.zeros((h, w), np.uint8)
    golan = json.loads((SEED / 'golan.geojson').read_text())
    for value, key in ((1, 'occupied'), (2, 'buffer')):
        rings = [np.column_stack(xy(*np.array(ring).T)) for ring in golan[key]]
        zones[mask(rings, w, h) > 0.5] = value
    apart = pos([r for r in control if r['on'] == '2026-03-14'])
    away, _ = cKDTree(apart).query(cells)
    other, _ = cKDTree(p[(p[:, 1] > xy(36, 33.4)[1]) & (cKDTree(apart).query(p)[0] > 1.5)]).query(cells)
    zones[(shape(other - away, 3.2) > 0) & (away.reshape(h, w) < 26) & (zones == 0) & (gx > xy(36.4, 33)[0])] = 3

    # Every line that divided the land, as a distance: the seams of the healed map.
    lines = np.zeros((h, w), bool)
    inside = mask(path_points(MAP['outline']), w, h) > 0.5
    for part in (held > 0, sdf > 0.5, year > 0.5):
        lines |= (part != nd.binary_erosion(part)) & nd.binary_erosion(inside, iterations=2)
    seams = np.clip(nd.distance_transform_edt(~lines) * 16, 0, 255).astype(np.uint8)
    zones[mask(path_points(MAP['outline']), w, h) < 0.5] = 9  # outside the country
    return [regime_end, start, end], [zones, seams]


CITIES = 'دمشق حلب حمص حماة اللاذقية طرطوس درعا السويداء القنيطرة الرقة الحسكة'.split() + ['دير الزور']
TOWNS = ['سراقب', 'معرة النعمان', 'خان شيخون', 'السفيرة', 'الرستن', 'تلبيسة', 'السلمية', 'تدمر', 'القصير', 'النبك', 'البوكمال', 'الميادين', 'جبلة', 'بانياس',
         'منبج', 'الطبقة', 'القامشلي', 'عين العرب (كوباني)', 'صيدنايا', 'الفوج 46', 'مدرسة المجنزرات', 'تل رفعت', 'قلعة حلب', 'السخنة', 'دوما', 'داريا', 'الصنمين']


def labels():
    """The names the map can show: place, position, hour on the story's clock, and 0 for a city, 1 for a town, 2 for a village."""
    codes = {t[0]: (t[4] / 10, t[5] / 10) for t in json.loads((ROOT / 'resources/data/atlas-towns.json').read_text())['towns']}
    rows = []
    for r in read('freed-places.csv') + read('joined-places.csv'):
        if r['name'].startswith(('بادية', 'غرب ', 'جبال ')): continue
        x, y = codes[r['place']] if '/' not in r['place'] else map(float, xy(*map(float, r['place'].split('/'))))
        rows.append([r['name'], round(x, 1), round(y, 1), round(story(r['when']), 2), 0 if r['name'] in CITIES else 1 if r['name'] in TOWNS else 2])
    # Free before the battle began.
    x, y = codes['C3871']
    rows.append(['إدلب', x, y, -999, 0])
    return sorted(rows, key=lambda row: (row[4], row[3]))


def main():
    a = argparse.ArgumentParser()
    a.add_argument('--cache', type=Path, required=True)
    a.add_argument('--width', type=int, default=2048)
    a.add_argument('--quality', type=int, default=62)
    o = a.parse_args()
    o.cache.mkdir(parents=True, exist_ok=True)
    OUT.mkdir(parents=True, exist_ok=True)
    sheet, high = relief(o.cache, o.width)
    sheet.save(OUT / 'land.webp', quality=o.quality, method=6)
    names = {'comment': 'Generated by scripts/liberation/build_land.py from storage/app/seed_data/liberation. Do not edit by hand.', 'places': labels()}
    (ROOT / 'resources/data/liberation-places.json').write_text(json.dumps(names, ensure_ascii=False, separators=(',', ':')) + '\n')
    fields, zones = times()
    raw = b''
    for f in fields:
        v = np.round(np.clip(f, -60, 1000) * 32).astype(np.int16)
        d = np.diff(v, axis=1, prepend=np.zeros((v.shape[0], 1), np.int16)).astype(np.uint16)
        raw += (d >> 8).astype(np.uint8).tobytes() + (d & 255).astype(np.uint8).tobytes()
    h, w = zones[0].shape
    low = Image.fromarray((high * 255).astype('uint8')).resize((w, h), Image.BOX)
    raw += b''.join(z.tobytes() for z in zones) + np.asarray(low).tobytes()
    (OUT / 'hours.bin').write_bytes(gzip.compress(raw, 9, mtime=0))
    print('land.webp', sheet.size, (OUT / 'land.webp').stat().st_size, '| hours.bin', zones[0].shape, (OUT / 'hours.bin').stat().st_size)
    return fields, zones[0]


if __name__ == '__main__':
    main()
