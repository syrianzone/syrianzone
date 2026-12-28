"""Turns the photographs of the museum into what its page needs.

    python scripts/museum/build_media.py <originals> <depth.onnx> [piece ...]

`sources.json` says how each photograph is treated. `<originals>` holds one picture per piece
(`<id>.jpg|png`) and, for what stands free, its cut-out (`<id>.mask.png`, white on the piece: `cut.swift`
makes it on a Mac). `<depth.onnx>` is Depth Anything V2 small, an open model that reads the relief.
Light and shadow are baked into the pictures, so the browser only has to show them.
Writes `public/assets/museum/` and the measures (`view`, `ratio`, `outline`) into `resources/data/museum.json`.
Without piece ids it also makes the places (`<originals>/place/<era>.jpg`), the ornament bands and the wall;
`scenes` as the only id makes just those.

Needs: pillow numpy scipy opencv-python-headless onnxruntime
"""
import json
import sys
from pathlib import Path

import cv2
import numpy as np
import onnxruntime as ort
from PIL import Image, ImageOps
from scipy import ndimage as nd

Image.MAX_IMAGE_PIXELS = None
ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'public/assets/museum'
DATA = ROOT / 'resources/data/museum.json'
MEAN, STD = np.array([0.485, 0.456, 0.406], 'float32'), np.array([0.229, 0.224, 0.225], 'float32')
LARGE, SHAPE, ROWS = 1080, 224, 56
# The longest side of a piece on the wall, by the columns of twelve it takes.
SHOWN = {4: 640, 5: 760, 6: 820, 7: 1000, 8: 1100, 12: 1300}
_model = []


def depth_of(rgb, size, model):
    if not _model:
        options = ort.SessionOptions()
        options.intra_op_num_threads = 4
        _model.append(ort.InferenceSession(model, options, providers=['CPUExecutionProvider']))
    x = cv2.resize(rgb, size, interpolation=cv2.INTER_AREA).astype('float32') / 255
    x = ((x - MEAN) / STD).transpose(2, 0, 1)[None]
    net = _model[0]
    return np.squeeze(net.run(None, {net.get_inputs()[0].name: x})[-1])


def cut_out(rgb, how, mask):
    """How much of each pixel belongs to the piece, 0..1."""
    if how == 'white':
        near = rgb.min(2) > 243
        seen, _ = nd.label(near)
        edge = np.unique(np.concatenate([seen[0], seen[-1], seen[:, 0], seen[:, -1]]))
        a = (~np.isin(seen, edge[edge > 0])).astype('float32')
        a = cv2.GaussianBlur(cv2.erode(a, np.ones((3, 3), 'uint8'), iterations=2), (0, 0), 1.2)
    else:
        a = mask.astype('float32') / 255
    solid, count = nd.label(a > 0.5)
    if count > 1:
        sizes = nd.sum(a > 0.5, solid, range(1, count + 1))
        keep = np.isin(solid, [i + 1 for i, s in enumerate(sizes) if s > max(sizes) * 0.04])
        a = a * cv2.dilate(keep.astype('uint8'), np.ones((9, 9), 'uint8'))
    return np.clip(a, 0, 1)


def fill(rgb, a):
    """Carries the piece's own colours past its outline, so no background shows at the edge."""
    inside = nd.binary_erosion(a > 0.92, iterations=2)
    at = nd.distance_transform_edt(~inside, return_distances=False, return_indices=True)
    out = rgb[at[0], at[1]]
    soft = cv2.GaussianBlur(out, (0, 0), 3)
    return np.where(inside[..., None], rgb, np.where((a > 0.5)[..., None], out, soft))


def box_of(a, pad):
    ys, xs = np.where(a > 0.5)
    p = int(max(ys.max() - ys.min(), xs.max() - xs.min()) * pad) + 1
    return max(0, xs.min() - p), max(0, ys.min() - p), min(a.shape[1], xs.max() + p + 1), min(a.shape[0], ys.max() + p + 1)


def save(array, path, size, quality=80):
    im = Image.fromarray(array)
    im.thumbnail((size, size), Image.LANCZOS)
    im.save(path, 'WEBP', quality=quality, method=6, alpha_quality=88)
    return im.size


def shadow_canvas(a, w, h, x, y):
    out = np.zeros((h, w), 'float32')
    out[y:y + a.shape[0], x:x + a.shape[1]] = a
    return out


def over(top, alpha, under, under_alpha):
    """One layer over another, colours not multiplied by alpha."""
    out = alpha + under_alpha * (1 - alpha)
    mix = (top * alpha[..., None] + under * (under_alpha * (1 - alpha))[..., None]) / np.maximum(out, 1e-4)[..., None]
    return mix, out


def on_show(piece, art, size):
    """The piece as it hangs or stands in its room: lit from above, its shadow behind it."""
    im = Image.fromarray(art)
    im.thumbnail((size, size), Image.LANCZOS)
    art = np.asarray(im).astype('float32')
    rgb, a = art[..., :3], art[..., 3] / 255
    h, w = a.shape
    k = max(h, w)
    side, top, low = round(k * 0.09), round(k * 0.04), round(k * 0.1)
    W, H = w + side * 2, h + top + low
    solid = shadow_canvas(a, W, H, side, top)
    if piece['rest'] == 'stand':
        rows = np.linspace(0, 1, h)[:, None, None]
        rgb = rgb * (1.07 - 0.3 * rows ** 1.6)
        foot = a[int(h * 0.93):].max(0)
        xs = np.where(foot > 0.5)[0]
        x0, x1 = side + xs.min(), side + xs.max()
        yy, xx = np.mgrid[0:H, 0:W].astype('float32')
        half = (x1 - x0) / 2
        near = np.clip(1.25 - np.hypot((xx - (x0 + x1) / 2) / (half * 1.06), (yy - (top + h - k * 0.008)) / (k * 0.022)), 0, 1)
        wide = np.clip(1.2 - np.hypot((xx - (x0 + x1) / 2 - half * 0.18) / (half * 1.35 + k * 0.03), (yy - (top + h)) / (k * 0.062)), 0, 1)
        shade = np.maximum(cv2.GaussianBlur(near, (0, 0), k * 0.006) * 0.95, cv2.GaussianBlur(wide, (0, 0), k * 0.014) * 0.6)
    else:
        move = lambda dx, dy, blur: cv2.GaussianBlur(nd.shift(solid, (k * dy, k * dx), order=1), (0, 0), k * blur)
        shade = np.maximum(move(0.012, 0.014, 0.008) * 0.75, move(0.03, 0.04, 0.026) * 0.6)
    colour = np.zeros((H, W, 3), 'float32')
    colour[top:top + h, side:side + w] = rgb
    out, alpha = over(colour, solid, np.full((H, W, 3), [6, 4, 2], 'float32'), np.clip(shade, 0, 1))
    done = np.dstack([out, alpha * 255]).clip(0, 255).astype('uint8')
    Image.fromarray(done).save(OUT / f"{piece['id']}.webp", 'WEBP', quality=80, method=6, alpha_quality=80)
    piece['view'] = [W, H]


def shape_of(rgb, a, how, model):
    """Red: how far the front stands out. Green: how far the back does. Both meet at the outline."""
    h, w = a.shape
    k = SHAPE / max(h, w)
    size = (max(8, round(w * k)), max(8, round(h * k)))
    m = cv2.resize(a, size, interpolation=cv2.INTER_AREA)
    grey = np.where(a[..., None] > 0.5, rgb, 128).astype('uint8')
    dk = 518 / max(h, w)
    depth = depth_of(grey, (max(14, round(w * dk / 14) * 14), max(14, round(h * dk / 14) * 14)), model)
    depth = cv2.resize(depth.astype('float32'), size, interpolation=cv2.INTER_AREA)
    inside = m > 0.5
    low, high = np.percentile(depth[inside], [4, 99])
    depth = np.clip((depth - low) / max(1e-6, high - low), 0, 1)
    # Depth right at the outline belongs to the background: take it from further in.
    core = nd.binary_erosion(inside, iterations=3)
    if core.sum() > 50:
        at = nd.distance_transform_edt(~core, return_distances=False, return_indices=True)
        depth = np.where(core, depth, depth[at[0], at[1]])
    depth = cv2.GaussianBlur(depth, (0, 0), 1.1)
    far = nd.distance_transform_edt(np.pad(inside, 1))[1:-1, 1:-1]
    swell = lambda r: np.sqrt(1 - (1 - np.clip(far / r, 0, 1)) ** 2)
    most = far.max()
    front = swell(max(4, most * how.get('edge', 0.35))) * (0.34 + 0.66 * depth) if not how.get('flat') else swell(4) * (0.5 + 0.5 * depth)
    back = swell(max(4, most * 0.8)) * 0.85 if not how.get('flat') else swell(3) * 0.5
    out = np.dstack([front, cv2.GaussianBlur(back.astype('float32'), (0, 0), 1.0), np.zeros_like(front)])
    return (np.clip(out, 0, 1) * 255).round().astype('uint8')


def outline_of(a):
    """The radius of a turned vessel at each height, for its height; its axis is the middle of its foot and rim."""
    h, w = a.shape
    solid = a > 0.5
    left = np.where(solid.any(1), solid.argmax(1), w / 2)
    right = np.where(solid.any(1), w - solid[:, ::-1].argmax(1), w / 2)
    half = (right - left) / 2
    half = nd.median_filter(half.astype('float32'), max(3, h // 90))
    rows = np.linspace(0, h - 1, ROWS)
    r = np.interp(rows, np.arange(h), nd.gaussian_filter1d(half, h / 260)) / h
    r[-1] = r[-2] * 0.97
    return [round(float(v), 4) for v in r], (left + right) / 2


def straight(rgb, quad):
    """What lies between four corners (shares of the photograph's width and height), seen from the front."""
    h, w = rgb.shape[:2]
    q = np.float32(quad) * [w, h]
    wide = round(max(np.linalg.norm(q[1] - q[0]), np.linalg.norm(q[2] - q[3])))
    tall = round(max(np.linalg.norm(q[3] - q[0]), np.linalg.norm(q[2] - q[1])))
    to = np.float32([[0, 0], [wide, 0], [wide, tall], [0, tall]])
    return cv2.warpPerspective(rgb, cv2.getPerspectiveTransform(q.astype('float32'), to), (wide, tall), flags=cv2.INTER_AREA)


def one(piece, how, originals, model):
    pid, form, shown = piece['id'], piece['form'], SHOWN[piece['span']]
    source = next(p for p in Path(originals).glob(f'{pid}.*') if p.stem == pid and p.suffix.lower() in ('.jpg', '.jpeg', '.png', '.webp', '.tif'))
    im = ImageOps.exif_transpose(Image.open(source))
    im = im.convert('RGBA') if 'A' in im.getbands() else im.convert('RGB')
    if im.mode == 'RGBA':
        ground = Image.new('RGBA', im.size, 'white')
        ground.alpha_composite(im)
        im = ground.convert('RGB')
    # The photograph with its cut-out as a fourth layer, so that both are cropped alike.
    im.thumbnail((3200, 3200), Image.LANCZOS)
    mask = Path(originals) / f'{pid}.mask.png'
    seen = Image.open(mask).convert('L').resize(im.size, Image.LANCZOS) if mask.exists() else Image.new('L', im.size, 255)
    rgb = np.dstack([np.asarray(im), np.asarray(seen)])
    h, w = rgb.shape[:2]
    if 'quad' in how:
        rgb = straight(rgb, how['quad'])
    elif 'crop' in how:
        x0, y0, x1, y1 = how['crop']
        rgb = rgb[round(y0 * h):round(y1 * h), round(x0 * w):round(x1 * w)]
    most = max(rgb.shape[:2])
    if most > 2000:
        k = 2000 / most
        rgb = cv2.resize(rgb, (round(rgb.shape[1] * k), round(rgb.shape[0] * k)), interpolation=cv2.INTER_AREA)
    rgb, mask = rgb[..., :3], rgb[..., 3]
    if how.get('lift'):
        rgb = np.clip(255 * (rgb / 255.0) ** (1 / how['lift']), 0, 255).astype('uint8')
    if form == 'picture':
        save(rgb, OUT / f'{pid}-large.webp', how.get('large', LARGE), 76)
        size = save(rgb, OUT / f'{pid}.webp', shown, 78)
        piece['ratio'], piece['view'] = round(size[0] / size[1], 4), list(size)
        return
    a = cut_out(rgb, how.get('cut'), mask)
    x0, y0, x1, y1 = box_of(a, 0.012 if form == 'figure' else 0)
    rgb, a = rgb[y0:y1, x0:x1], a[y0:y1, x0:x1]
    full = fill(rgb, a)
    if form == 'figure':
        shape = shape_of(rgb, a, how, model)
        Image.fromarray(shape).save(OUT / f'{pid}-shape.webp', 'WEBP', lossless=True, method=6)
        art = np.dstack([full, (np.clip((a - 0.25) / 0.5, 0, 1) * 255).astype('uint8')])
        size = save(art, OUT / f'{pid}-large.webp', LARGE, 76)
        piece['ratio'] = round(size[0] / size[1], 4)
        on_show(piece, art, shown)
        return art
    outline, middle = outline_of(a)
    # Straighten the axis, so the photograph sits on the turned form.
    half = int(np.ceil(max(outline) * a.shape[0])) + 2
    axis = float(np.median(middle))
    pad = half + 4
    wide = np.pad(full, ((0, 0), (pad, pad), (0, 0)), mode='edge')
    start = int(round(axis + pad - half))
    art = wide[:, start:start + half * 2]
    save(art, OUT / f'{pid}-large.webp', LARGE, 76)
    clear = np.pad(a, ((0, 0), (pad, pad)))[:, start:start + half * 2]
    cut = np.dstack([art, (np.clip((clear - 0.25) / 0.5, 0, 1) * 255).astype('uint8')])
    on_show(piece, cut, shown)
    piece['ratio'] = round(half * 2 / a.shape[0], 4)
    piece['outline'] = outline
    return cut


def opened(path, most=3200):
    im = Image.open(path).convert('RGB')
    im.thumbnail((most, most), Image.LANCZOS)
    return np.asarray(im)


def place(era, how, originals):
    """The photograph that opens an era, toned down to an evening light so that all of them belong together."""
    rgb = opened(Path(originals) / 'place' / f'{era}.jpg', 1920)
    h, w = rgb.shape[:2]
    if 'clear' in how:
        # A modern thing in the sky, painted over with the sky around it.
        m = np.zeros((h, w), 'uint8')
        for x0, y0, x1, y1 in how['clear']:
            m[round(y0 * h):round(y1 * h), round(x0 * w):round(x1 * w)] = 255
        rgb = cv2.inpaint(rgb, m, 7, cv2.INPAINT_TELEA)
    x0, y0, x1, y1 = how.get('crop', [0, 0, 1, 1])
    c = rgb[round(y0 * h):round(y1 * h), round(x0 * w):round(x1 * w)].astype('float32') / 255
    grey = (c @ np.array([0.3, 0.59, 0.11], 'float32'))[..., None]
    c = grey + (c - grey) * how.get('colour', 0.9)
    c = np.clip(c, 0, 1) ** how.get('dusk', 1.35) * np.array(how.get('tint', [1.04, 0.97, 0.86]), 'float32')
    art = (np.clip(c, 0, 1) * 255).astype('uint8')
    save(art, OUT / f'place-{era}.webp', 1700, how.get('quality', 68))
    save(art, OUT / f'place-{era}-small.webp', 1000, 70)


def band(era, how, originals):
    """A strip of real ornament from one of the era's own pieces, mirrored so that it repeats without a seam."""
    rgb = opened(Path(originals) / f"{how['of']}.jpg")
    h, w = rgb.shape[:2]
    if 'ring' in how:
        cx, cy, rx, ry = np.float32(how['ring'][:4]) * [w, h, w, h]
        out, into, a0, a1 = how['ring'][4:]
        t, r = np.linspace(a0, a1, 1800) * np.pi, np.linspace(out, into, 200)[:, None]
        rgb = cv2.remap(rgb, (cx + r * rx * np.cos(t)).astype('float32'), (cy + r * ry * np.sin(t)).astype('float32'), cv2.INTER_AREA)
    elif 'quad' in how:
        rgb = straight(rgb, how['quad'])
    else:
        x0, y0, x1, y1 = how['crop']
        rgb = np.rot90(rgb[round(y0 * h):round(y1 * h), round(x0 * w):round(x1 * w)], how.get('turn', 0)).copy()
    if how.get('bow'):
        # A band around a round body sags in the photograph: lift it straight.
        h, w = rgb.shape[:2]
        yy, xx = np.mgrid[0:h, 0:w].astype('float32')
        rgb = cv2.remap(rgb, xx, yy + how['bow'] * h * (1 - (2 * xx / w - 1) ** 2), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
        rgb = rgb[: round(h * (1 - how['bow']))] if how['bow'] > 0 else rgb
    rgb = cv2.resize(rgb, (round(rgb.shape[1] * 112 / rgb.shape[0]), 112), interpolation=cv2.INTER_AREA)[:, :1100].astype('float32')
    even = cv2.GaussianBlur(rgb.mean(2), (0, 0), 70)[..., None]
    rgb = np.clip(rgb * (how.get('light', 104) / np.maximum(even, 8)), 0, 255)
    Image.fromarray(np.hstack([rgb, rgb[:, ::-1]]).astype('uint8')).save(OUT / f'band-{era}.webp', 'WEBP', quality=74, method=6)


def rough(h, w, seed=5):
    """The light and dark of a plastered wall, repeating at its edges."""
    r = np.random.default_rng(seed)
    g = lambda s: nd.gaussian_filter(r.normal(size=(h, w)), s, mode='wrap')
    z = g(1.2) * 0.5 + g((3, 7)) * 1.6 + g(40) * 9
    dy = np.roll(z, -1, 0) - np.roll(z, 1, 0)
    dx = np.roll(z, -1, 1) - np.roll(z, 1, 1)
    return np.clip((-dx * 0.3 - dy * 0.4) * 1.6 + g(60) * 5, -0.5, 0.5)


def wall():
    l = rough(360, 420)
    out = np.dstack([np.where(l > 0, 255, 0)] * 3 + [np.abs(l) * 2 * np.where(l > 0, 20, 62)])
    Image.fromarray(out.clip(0, 255).astype('uint8')).save(OUT / 'wall.webp', 'WEBP', quality=10, method=6, alpha_quality=22)


def main():
    originals, model, *only = sys.argv[1:]
    OUT.mkdir(parents=True, exist_ok=True)
    data = json.loads(DATA.read_text())
    sources = json.loads((Path(__file__).parent / 'sources.json').read_text())
    scenes = not only or 'scenes' in only
    for piece in data['pieces']:
        pid = piece['id']
        if not only or pid in only:
            one(piece, sources['pieces'].get(pid, {}), originals, model)
            print(pid, piece['view'], flush=True)
    if scenes:
        for era in data['eras']:
            place(era['id'], sources['places'].get(era['id'], {}), originals)
            band(era['id'], sources['bands'][era['id']], originals)
        wall()
    DATA.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n')


if __name__ == '__main__':
    main()
