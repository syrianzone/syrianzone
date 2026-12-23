"""Artificial sky glow from upward radiance, after Duriscoe et al. 2018.

The all-sky light pollution ratio (ALR) is the artificial brightness averaged
over the whole sky, divided by the natural 250 ucd/m2. Equation 9 sums every
15 arcsecond source within 300 km, weighted by distance; equation 11 gives the
exponent, and 562.72 is the paper's calibration against ground photometry.

The paper sets radiance below 0.5 to zero as sensor noise, and sums cells of an
equal-area grid, 450 m wide on its maps. Our samples shrink northward, so each
one is weighted by its area over that cell's.
"""
from __future__ import annotations

import numpy as np

CALIBRATION = 562.72
RADIUS_KM = 300.0
NEAREST_KM = 0.4  # the relation is not validated closer than about one sample
SAMPLES = 240  # source samples per degree
KM_PER_DEGREE = 111.195
RATIO_MIN = 0.001
RATIO_MAX = 1000.0
RATIO_CODES = 254
CELL_KM = 0.45
NOISE_FLOOR = 0.5  # nW/cm2/sr
CITY_KM = 25.0
CITY_BLOCK = 8
OTHER_KM = 12.0
NO_SOURCE = 255


def weight(distance):
    """Eq. 11 exponent applied to a distance in km."""
    d = np.maximum(distance, NEAREST_KM)
    return np.where(distance <= RADIUS_KM, d ** (-2.3 * (d / 350) ** 0.28), 0.0)


def typical_radiance(months):
    """Median of the valid months per sample. A sample with none counts as unlit."""
    valid = np.isfinite(months)
    none = ~valid.any(axis=0)
    filled = np.where(valid, months, np.inf)
    filled.sort(axis=0)
    count = np.maximum(valid.sum(axis=0), 1)
    low = np.take_along_axis(filled, ((count - 1) // 2)[None], axis=0)[0]
    high = np.take_along_axis(filled, (count // 2)[None], axis=0)[0]
    with np.errstate(invalid="ignore"):
        middle = (low + high) / 2
    return np.where(none, 0.0, middle), float(none.mean())


def source_light(radiance, window):
    """Radiance above the noise floor, times each sample's area in 450 m cells."""
    lat = -(np.arange(window[1], window[3]) + 0.5) / SAMPLES
    area = np.cos(np.radians(lat)) * (KM_PER_DEGREE / SAMPLES) ** 2 / CELL_KM ** 2
    return np.where(radiance < NOISE_FLOOR, 0.0, radiance * area[:, None]).astype(np.float32)


def sample_cells(window, frame):
    """Overview row and column of every source sample; -1 outside the frame."""
    left, top, right, bottom = window
    lon = (np.arange(left, right) + 0.5) / SAMPLES
    lat = -(np.arange(top, bottom) + 0.5) / SAMPLES
    col = np.floor((lon - frame["min_lon"]) / frame["cell_lon"]).astype(int)
    row = np.floor((frame["max_lat"] - lat) / frame["cell_lat"]).astype(int)
    col[(col < 0) | (col >= frame["cols"])] = -1
    row[(row < 0) | (row >= frame["rows"])] = -1
    return row, col


def _fast_length(size):
    while True:
        rest = size
        for prime in (2, 3, 5):
            while rest % prime == 0:
                rest //= prime
        if rest == 1:
            return size
        size += 1


def sky_glow(light, window, frame, inside, band=60):
    """Mean ALR of every overview cell inside Syria.

    A degree of longitude shrinks northward, so the kernel is rebuilt for each
    band of source rows (a quarter of a degree by default).
    """
    row_of, col_of = sample_cells(window, frame)
    top = window[1]
    sums, counts = np.zeros(inside.shape), np.zeros(inside.shape)
    inside_rows = np.flatnonzero(inside.any(axis=1))
    wanted = np.flatnonzero((row_of >= inside_rows[0]) & (row_of <= inside_rows[-1]))
    step_y = KM_PER_DEGREE / SAMPLES
    reach_y = int(RADIUS_KM / step_y) + 1
    cols = np.flatnonzero(col_of >= 0)
    for start in range(wanted[0], wanted[-1] + 1, band):
        stop = min(start + band, wanted[-1] + 1)
        lat = -(top + (start + stop) / 2) / SAMPLES
        step_x = step_y * np.cos(np.radians(lat))
        reach_x = int(RADIUS_KM / step_x) + 1
        first, last = max(0, start - reach_y), min(light.shape[0], stop + reach_y)
        source = light[first:last]
        dy = np.arange(-reach_y, reach_y + 1)[:, None] * step_y
        dx = np.arange(-reach_x, reach_x + 1)[None, :] * step_x
        kernel = weight(np.hypot(dx, dy)).astype(np.float32)
        shape = tuple(_fast_length(a + b - 1) for a, b in zip(source.shape, kernel.shape))
        full = np.fft.irfft2(np.fft.rfft2(source, shape) * np.fft.rfft2(kernel, shape), shape)
        rows = np.arange(start, stop)
        glow = full[np.ix_(rows - first + reach_y, cols + reach_x)] / CALIBRATION
        index = (row_of[rows][:, None] * frame["cols"] + col_of[cols][None]).ravel()
        sums += np.bincount(index, weights=np.maximum(glow, 0).ravel(), minlength=inside.size).reshape(inside.shape)
        counts += np.bincount(index, minlength=inside.size).reshape(inside.shape)
    ratio = np.full(inside.shape, np.nan)
    if (counts[inside] == 0).any():
        raise ValueError("The source window does not cover Syria.")
    ratio[inside] = sums[inside] / counts[inside]
    return ratio


def _distance(lat_a, lon_a, lat_b, lon_b):
    scale = np.cos(np.radians((lat_a + lat_b) / 2))
    return KM_PER_DEGREE * np.hypot(lat_a - lat_b, (lon_a - lon_b) * scale)


def strongest_source(light, window, frame, inside, ratio, cities):
    """The source that adds most to each cell, its share in percent, and the unnamed sources.

    A listed city owns the light nearer to it than to any other, up to CITY_KM.
    The rest, such as oil fields and unlisted towns, is gathered around its
    brightest spots within OTHER_KM. Those follow the cities in the numbering,
    so a page can point at one without a name for it.
    """
    left, top, _, _ = window
    rows = np.arange(0, light.shape[0], CITY_BLOCK)
    cols = np.arange(0, light.shape[1], CITY_BLOCK)
    blocks = np.add.reduceat(np.add.reduceat(light, rows, axis=0), cols, axis=1)
    y, x = np.nonzero(blocks > 0)
    lit = blocks[y, x].astype(np.float64)
    lat = -(top + rows[y] + CITY_BLOCK / 2) / SAMPLES
    lon = (left + cols[x] + CITY_BLOCK / 2) / SAMPLES

    to_city = np.stack([_distance(lat, lon, city["lat"], city["lng"]) for city in cities])
    owner = np.where(to_city.min(axis=0) <= CITY_KM, to_city.argmin(axis=0), -1)
    others = []
    while len(cities) + len(others) < NO_SOURCE:
        free = np.flatnonzero(owner < 0)
        if not len(free):
            break
        peak = free[lit[free].argmax()]
        mine = free[_distance(lat[free], lon[free], lat[peak], lon[peak]) <= OTHER_KM]
        owner[mine] = len(cities) + len(others)
        others.append([round(float(np.average(axis[mine], weights=lit[mine])), 3) for axis in (lat, lon)])

    at_row, at_col = np.nonzero(inside)
    cell_lat = frame["max_lat"] - (at_row + 0.5) * frame["cell_lat"]
    cell_lon = frame["min_lon"] + (at_col + 0.5) * frame["cell_lon"]
    added = np.zeros((len(cities) + len(others), len(at_row)))
    for index in range(len(added)):
        mine = owner == index
        if mine.any():
            reach = weight(_distance(cell_lat[:, None], cell_lon[:, None], lat[mine][None], lon[mine][None]))
            added[index] = reach @ lit[mine] / CALIBRATION
    part = np.clip(added.max(axis=0) / np.maximum(ratio[inside], 1e-9), 0, 1)
    source = np.full(inside.shape, NO_SOURCE, dtype=np.uint8)
    share = np.zeros(inside.shape, dtype=np.uint8)
    source[inside] = np.where(part > 0, added.argmax(axis=0), NO_SOURCE)
    share[inside] = np.rint(part * 100)
    used = np.unique(source[inside])
    kept = [index for index in range(len(others)) if len(cities) + index in used]
    renumber = np.arange(256, dtype=np.uint8)
    for new, old in enumerate(kept):
        renumber[len(cities) + old] = len(cities) + new
    return renumber[source], share, [others[index] for index in kept]


def encode_ratio(ratio, inside):
    codes = np.full(inside.shape, 255, dtype=np.uint8)
    values = np.clip(ratio[inside], RATIO_MIN, RATIO_MAX)
    codes[inside] = np.rint((RATIO_CODES - 1) * np.log(values / RATIO_MIN) / np.log(RATIO_MAX / RATIO_MIN))
    return codes
