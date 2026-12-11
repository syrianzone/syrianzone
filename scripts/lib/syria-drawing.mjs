// The parts of a drawing of Syria that every generated map on the site shares:
// the frame, the sea, the neighbours' names, the label search and the scale
// bar. `scripts/export-crossings-map.mjs` (/crossings) and
// `scripts/atlas/build-geometry.mjs` (/atlas) both import them, so the two
// drawings put the sea, the names and the scale in the same place.

import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { distanceToRings, insidePolygon, insideRing, pathOf, simplify } from './geo.mjs'
import { inkWidth } from '../og/lib/engine.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const CROSSINGS = join(ROOT, 'resources', 'data', 'crossings.json')

/** Width of the projected drawing. Height follows the frame; the reader scales it. */
export const WIDTH = 1000
/**
 * The window the drawing shows: Syria, a Mediterranean band wide enough to
 * hold the ports and their name, and enough neighbouring land for four country
 * labels. The page covers the pane with it, so a pane of another aspect crops
 * the drawing's margins and never the country.
 */
export const FRAME = { minLon: 33.063, maxLon: 44.151, minLat: 31.128, maxLat: 38.684 }
/**
 * The pane aspects (width / height) the drawing is laid out for. From `lg` the
 * pane is the window beside a 320–440px sidebar, under the navbar and the
 * browser's chrome: about 1.1 on a 1024×768 screen and 1.7 on a 1920×1080 one.
 * Below `lg` it is the full width at 45vh: about 1.0 on a phone and 1.7 on a
 * portrait tablet. A pane outside this range still works; it crops into `SAFE`.
 */
export const PANE_ASPECT = { min: 1.0, max: 1.75 }

/**
 * Syria's coastline is the one run of boundary vertices west of this meridian.
 * The land borders with Lebanon sit south of `latMin`, the Turkish border north
 * of `latMax`, so the window is unambiguous — and `seaPath` fails loudly if the
 * boundary file is ever swapped for one where it is not.
 *
 * `latMax` stops a touch short of the border: Kessab sits ~4px offshore at this
 * scale, and a land crossing drawn in the water reads as a mistake. The sliver
 * that leaves is behind Syria's own fill.
 */
const COAST = { maxLon: 36.06, latMin: 34.4, latMax: 35.8 }

/**
 * The only drawn lines that are not traced from the boundary file: the coast
 * north of the Syrian border and the coast south of it. Both are placed from the
 * real shape of the Levant (İskenderun bay, the Cilician shore, Tripoli and
 * Beirut, Tyre and Haifa) because they are what the Mediterranean band is drawn
 * against — and they run off the frame, so no endpoint is ever visible.
 */
const TURKISH_COAST = [
  [35.88, 35.86],
  [35.96, 36.0],
  [36.05, 36.15],
  [36.13, 36.34],
  [36.2, 36.55],
  [36.05, 36.68],
  [35.86, 36.72],
  [35.55, 36.62],
  [35.2, 36.63],
  [34.9, 36.72],
  [34.63, 36.78],
  [34.4, 36.71],
  [34.15, 36.6],
  [33.93, 36.4],
  [33.75, 36.34],
  [33.5, 36.25],
  [33.25, 36.15],
  [FRAME.minLon, 36.08],
]
const LEVANT_COAST = [
  [34.33, FRAME.minLat],
  [34.42, 31.35],
  [34.5, 31.6],
  [34.65, 31.8],
  [34.77, 32.08],
  [34.89, 32.5],
  [34.99, 32.82],
  [35.1, 33.1],
  [35.2, 33.27],
  [35.37, 33.56],
  [35.48, 33.9],
  [35.63, 34.12],
  [35.65, 34.25],
  [35.83, 34.44],
  [35.98, 34.63],
]

/**
 * Where each neighbour's name goes, placed by hand and held to the drawing by
 * the tests: in neighbouring land on its own side of Syria, inside `SAFE`.
 * `key` is the crossing `direction` it names — the name itself is read from the
 * crossings on that border — so a search that empties a border can fade its
 * label. Jordan's sits in its north-eastern arm: the land under the southern
 * border is cropped on wide panes.
 */
const LABEL_ANCHORS = [
  { key: 'north', lon: 39.0, lat: 37.15 },
  { key: 'east', lon: 41.9, lat: 35.0 },
  { key: 'south', lon: 38.0, lat: 32.6 },
  { key: 'west', lon: 35.95, lat: 34.4 },
]
/** The water next to the ports, which no crossing names. */
const SEA_LABEL = { key: 'sea', text: 'البحر المتوسط', lon: 34.78, lat: 34.95 }

/** One degree of latitude, in kilometres. Used only for the scale bar. */
const KM_PER_DEGREE = 111.32

/**
 * The rectangle every aspect in `PANE_ASPECT` shows. The pane covers with the
 * drawing (`xMidYMid slice`): the narrowest pane keeps the full height and
 * crops the sides, the widest keeps the full width and crops top and bottom.
 */
export function safeArea(height) {
  const halfWidth = Math.min(WIDTH, height * PANE_ASPECT.min) / 2
  const halfHeight = Math.min(height, WIDTH / PANE_ASPECT.max) / 2
  return {
    left: Math.ceil(WIDTH / 2 - halfWidth),
    right: Math.floor(WIDTH / 2 + halfWidth),
    top: Math.ceil(height / 2 - halfHeight),
    bottom: Math.floor(height / 2 + halfHeight),
  }
}

/**
 * The Mediterranean, as one projected path: the coast traced from the
 * boundary's mainland ring, closed over Turkey, along the frame and back up
 * the Levant coast. `mainland` is in lon/lat.
 */
export function seaPath(mainland, project, tolerance) {
  // The coast is one contiguous run of the mainland ring inside COAST. A gap in
  // it, or a run too short to be a coastline, means the boundary file changed
  // shape and the frame must be re-checked rather than silently mis-drawn.
  const coastIndexes = []
  mainland.forEach(([lon, lat], index) => {
    if (lon < COAST.maxLon && lat > COAST.latMin && lat < COAST.latMax) coastIndexes.push(index)
  })
  if (coastIndexes.length < 500) {
    throw new Error(`coastline run is ${coastIndexes.length} points; expected the Levant coast`)
  }
  const coastFirst = coastIndexes[0]
  const coastLast = coastIndexes[coastIndexes.length - 1]
  if (coastLast - coastFirst + 1 !== coastIndexes.length) {
    throw new Error('the coastline is not one contiguous run')
  }
  const coast = mainland.slice(coastFirst, coastLast + 1)
  // The run starts on the last few kilometres of the land border with Lebanon,
  // flat at Arida's latitude: trimmed so the shoreline begins where it turns
  // north, instead of opening with a hook to the west.
  while (coast.length > 2 && Math.abs(coast[0][1] - coast[1][1]) < 0.02) coast.shift()
  const coastStart = coast[0]
  const coastEnd = coast[coast.length - 1]
  if (!(coastStart[1] < COAST.latMin + 0.5 && coastEnd[1] > COAST.latMax - 0.5)) {
    throw new Error(`coastline runs ${coastStart.join(',')} -> ${coastEnd.join(',')}; expected south -> north`)
  }

  // The sea is that coast plus the two decorative edges, closed along the frame:
  // up the traced coast, out over Turkey, down the frame's west edge, along the
  // bottom, and back north up the Levant coast.
  const sea = [
    ...coast.map(project),
    ...TURKISH_COAST.map(project),
    project([FRAME.minLon, FRAME.minLat]),
    ...LEVANT_COAST.map(project),
  ]
  // The Levant coast is listed south -> north, so the closing Z returns to the
  // traced coast's southern tip without a duplicate vertex.
  return pathOf(simplify(sea, tolerance))
}

/** The neighbour each border's crossings name; one per direction, or the data changed shape. */
function countryByDirection() {
  const { crossings } = JSON.parse(readFileSync(CROSSINGS, 'utf8'))
  const names = new Map()
  for (const { direction, country } of crossings) {
    if (!country) continue
    if (names.has(direction) && names.get(direction) !== country) {
      throw new Error(`crossings on the ${direction} border name both ${names.get(direction)} and ${country}`)
    }
    names.set(direction, country)
  }
  return names
}

/** The four neighbours' names and the sea's, projected onto the drawing. */
export function neighbourLabels(project) {
  const countries = countryByDirection()
  const labels = [
    ...LABEL_ANCHORS.map(({ key, lon, lat }) => {
      const text = countries.get(key)
      if (!text) throw new Error(`no crossing names the country on the ${key} border`)
      return { key, text, lon, lat }
    }),
    SEA_LABEL,
  ]

  return labels.map(({ key, text, lon, lat }) => {
    const [x, y] = project([lon, lat])
    return { key, text, x, y }
  })
}

/** A scale bar of `km`, in the drawing's units. */
export function scaleBar(projection, km = 100) {
  return { km, px: Math.round((km / KM_PER_DEGREE) * projection.scale * 10) / 10 }
}

/**
 * Places names on a drawing. Each name goes where its box sits deepest inside
 * its own polygon (the visual centre an atlas would pick), subject to hard
 * rules: the box stays inside `container` and inside `bounds`, clear of every
 * marker and of the names already placed. Smaller shapes are placed first,
 * since they have the fewest spots. A shape too small to hold its name gets the
 * spot whose centre is deepest in it, or nearest to it — the name then spills
 * into its neighbour.
 *
 * `items` are `{ id, text, polygon: [outer, ...holes], box }` in drawing units;
 * `style` is `{ size, halfHeight, padding, markerReach, grid, reach, refine }`
 * (`reach`: how far beyond its shape's box a name may go; `refine`: when above
 * 1, search a grid that many times coarser first, then the fine grid around the
 * best spot it found) and `weight` is the font weight the box is measured at.
 */
export function placeLabels({ items, container, bounds, markers = [], style, weight = 700 }) {
  const { size, halfHeight, padding, markerReach = 0, grid, reach: beyond, refine = 1 } = style
  const placed = []
  const clearOf = (a, b) =>
    a.right + padding < b.left || b.right + padding < a.left || a.bottom + padding < b.top || b.bottom + padding < a.top

  const sorted = items
    .map((item) => ({ ...item, area: (item.box.right - item.box.left) * (item.box.bottom - item.box.top) }))
    .sort((a, b) => a.area - b.area)
  for (const { id, text, polygon, box } of sorted) {
    const halfWidth = inkWidth(`<text font-size="${size}" font-weight="${weight}">${text}</text>`) / 2
    let best = null

    const consider = (x, y) => {
      const label = { left: x - halfWidth, right: x + halfWidth, top: y - halfHeight, bottom: y + halfHeight }
      if (label.left < bounds.left || label.right > bounds.right || label.top < bounds.top || label.bottom > bounds.bottom) return
      if (markers.some(([mx, my]) => Math.hypot(Math.max(label.left - mx, 0, mx - label.right), Math.max(label.top - my, 0, my - label.bottom)) < markerReach)) return
      if (!placed.every((other) => clearOf(label, other.box))) return

      // Positive inside the shape (how deep), negative outside (how far).
      // Scored before the costly border check, which only a better spot needs.
      const depth = distanceToRings([x, y], polygon) * (insidePolygon([x, y], polygon) ? 1 : -1)
      if (best && depth <= best.depth) return

      // Inside the container, and off its border line by the padding. A centre
      // far enough from the border settles it for the whole box at once.
      if (!insideRing([x, y], container)) return
      if (distanceToRings([x, y], [container]) < Math.hypot(halfWidth, halfHeight) + padding) {
        const edge = [
          [label.left, label.top], [x, label.top], [label.right, label.top], [label.right, y],
          [label.right, label.bottom], [x, label.bottom], [label.left, label.bottom], [label.left, y],
        ]
        if (!edge.every((point) => insideRing(point, container) && distanceToRings(point, [container]) >= padding)) return
      }

      best = { x, y, depth, box: label }
    }
    const scan = (left, right, top, bottom, step) => {
      for (let x = left; x <= right; x += step) {
        for (let y = top; y <= bottom; y += step) consider(x, y)
      }
    }

    // Search around the shape, wide enough for a name to sit beside a tiny one.
    const reach = halfWidth + beyond
    const [left, right, top, bottom] = [box.left - reach, box.right + reach, box.top - reach, box.bottom + reach]
    scan(left, right, top, bottom, grid * refine)
    if (refine > 1) {
      if (best) {
        const near = grid * refine
        scan(Math.max(left, best.x - near), Math.min(right, best.x + near), Math.max(top, best.y - near), Math.min(bottom, best.y + near), grid)
      } else {
        scan(left, right, top, bottom, grid)
      }
    }

    if (!best) throw new Error(`no room for the ${id} label`)
    placed.push({ id, text, ...best })
  }

  return placed.sort((a, b) => a.id.localeCompare(b.id))
}
