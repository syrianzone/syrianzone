"""Makes the three plain surfaces of the museum's halls: floor slabs, façade panels and wall plaster.

    python scripts/museum/build_hall.py

They are drawn from noise, so they belong to nobody. Writes `public/assets/museum/hall/`.
Needs: pillow numpy
"""
from pathlib import Path

import numpy as np
from PIL import Image

OUT = Path(__file__).resolve().parents[2] / 'public/assets/museum/hall'
random = np.random.default_rng(11)


def noise(size, power, low=1):
    """Cloudy noise that repeats without a seam; a higher power makes larger clouds."""
    y, x = np.fft.fftfreq(size)[:, None] * size, np.fft.fftfreq(size)[None] * size
    r = np.hypot(x, y)
    r[0, 0] = 1
    keep = r ** -power * (r >= low)
    n = np.fft.ifft2(np.fft.fft2(random.standard_normal((size, size))) * keep).real
    return (n - n.mean()) / n.std()


def save(name, colour, quality):
    Image.fromarray((np.clip(colour, 0, 1) * 255).astype('uint8')).save(OUT / f'{name}.webp', quality=quality, method=6)


def laid(size, across, down, joint, depth, change, body):
    """Slabs side by side, each a little different, with a fine dark joint between them."""
    out = np.zeros((size, size, 3))
    w, h = size // across, size // down
    for j in range(down):
        for i in range(across):
            shift = tuple(random.integers(size, size=2))
            out[j * h:(j + 1) * h, i * w:(i + 1) * w] = np.roll(body, shift, (0, 1))[j * h:(j + 1) * h, i * w:(i + 1) * w] * (1 + random.uniform(-change, change))
    x, y = np.arange(size) % w, np.arange(size) % h
    edge = np.minimum(np.minimum(x, w - 1 - x)[None], np.minimum(y, h - 1 - y)[:, None])
    return out * (1 - depth * np.exp(-((edge / joint) ** 2)))[..., None]


def tone(low, high, t):
    t = np.clip(t, 0, 1)[..., None]
    return np.array(low) / 255 * (1 - t) + np.array(high) / 255 * t


OUT.mkdir(parents=True, exist_ok=True)
S = 1024
# Fine terrazzo: calm from afar, small chips up close.
chips = noise(S, 0.35, 40)
floor = tone((206, 201, 193), (232, 228, 221), 0.5 + 0.13 * noise(S, 1.8) + 0.05 * noise(S, 0.9, 8))
floor = np.where(chips[..., None] > 2.1, floor * 0.84, np.where(chips[..., None] < -2.2, floor * 1.08, floor))
save('slab', laid(S, 2, 2, 1.3, 0.5, 0.018, floor), 80)
stone = tone((214, 208, 198), (238, 233, 225), 0.5 + 0.14 * noise(S, 1.7) + 0.05 * noise(S, 1.0, 6))
save('panel', laid(S, 2, 4, 1.7, 0.55, 0.03, stone), 80)
save('plaster', tone((242, 242, 242), (250, 250, 250), 0.5 + 0.12 * noise(512, 1.3, 3) + 0.09 * noise(512, 0.6, 20)), 78)
