// Exports the geometry behind the /crossings illustration.
//
//   node scripts/export-crossings-map.mjs   -> writes resources/data/crossings-map.json
//
// The page is deterministic: Syria's outline and the sea around it never change,
// and only the twenty crossings' colours move. So the geometry is projected here,
// once, to a fixed 1000-wide viewBox — the browser gets path strings, not a map
// engine. The projection is the site's equirectangular one (`scripts/lib/geo.mjs`)
// and it is stored with the paths so a crossing's lat/lng lands on the drawing.
//
// Everything except the two decorative coast edges is derived from the boundary
// file the basemap itself paints (`syria_fill` / `syria_border`). The file is
// committed; `scripts/export-crossings-map.test.ts` fails when it is stale.

import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { distanceToRings, equirectangular, insidePolygon, insideRing, pathOf, rings, round, simplify } from './lib/geo.mjs'
import { init as initFonts, inkWidth } from './og/lib/engine.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SOURCE = join(ROOT, 'public', 'assets', 'population', 'syria_border.geojson')
const CROSSINGS = join(ROOT, 'resources', 'data', 'crossings.json')
const GOVERNORATE_SHAPES = join(ROOT, 'public', 'assets', 'population', 'syr_admin1_opt.geojson')
const GOVERNORATE_NAMES = join(ROOT, 'resources', 'data', 'governorates.json')
const OUT = join(ROOT, 'resources', 'data', 'crossings-map.json')

/** Width of the projected drawing. Height follows the frame; the reader scales it. */
const WIDTH = 1000
/**
 * The window the illustration shows: Syria, a Mediterranean band wide enough to
 * hold the ports and their name, and enough neighbouring land for four country
 * labels. The page covers the pane with it, so a pane of another aspect crops
 * the drawing's margins and never the country.
 */
const FRAME = { minLon: 33.063, maxLon: 44.151, minLat: 31.128, maxLat: 38.684 }
/**
 * The pane aspects (width / height) the drawing is laid out for. From `lg` the
 * pane is the window beside a 320–440px sidebar, under the navbar and the
 * browser's chrome: about 1.1 on a 1024×768 screen and 1.7 on a 1920×1080 one.
 * Below `lg` it is the full width at 45vh: about 1.0 on a phone and 1.7 on a
 * portrait tablet. A pane outside this range still works; it crops into `SAFE`.
 */
const PANE_ASPECT = { min: 1.0, max: 1.75 }
/** Douglas-Peucker tolerance in projected px. 1000px wide makes 1px invisible. */
const TOLERANCE = 1

/**
 * Syria's coastline is the one run of boundary vertices west of this meridian.
 * The land borders with Lebanon sit south of `latMin`, the Turkish border north
 * of `latMax`, so the window is unambiguous — and `buildCrossingsMap` fails
 * loudly if the boundary file is ever swapped for one where it is not.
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

/**
 * Governorate names: set inside Syria, a size below the neighbours' and in the
 * site font, so they read as the second level of the drawing. `size` is the
 * font size in drawing units; `padding` is the clear space kept around each
 * name, and `markerReach` the space a marker and its ring take up.
 */
export const GOVERNORATE_LABEL = { size: 10, halfHeight: 7, padding: 3, markerReach: 14 }
/** The grid, in drawing units, the label search tries anchors on. */
const LABEL_GRID = 2

/** One degree of latitude, in kilometres. Used only for the scale bar. */
const KM_PER_DEGREE = 111.32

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

/**
 * The rectangle every aspect in `PANE_ASPECT` shows. The pane covers with the
 * drawing (`xMidYMid slice`): the narrowest pane keeps the full height and
 * crops the sides, the widest keeps the full width and crops top and bottom.
 */
function safeArea(height) {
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
 * Places the fourteen governorate names. Each name goes where its box sits
 * deepest inside its own governorate (the visual centre an atlas would pick),
 * subject to hard rules: the box stays inside Syria and inside `safe`, clear of
 * every crossing marker and of the names already placed. Smaller governorates
 * are placed first, since they have the fewest spots. A governorate too small
 * to hold its name (Damascus, Quneitra) gets the spot whose centre is deepest
 * in it, or nearest to it — the name then spills into its neighbour.
 */
function placeGovernorateLabels({ project, mainland, safe, markers }) {
  const names = new Map(JSON.parse(readFileSync(GOVERNORATE_NAMES, 'utf8')).map((g) => [g.pcode, g]))
  const shapes = JSON.parse(readFileSync(GOVERNORATE_SHAPES, 'utf8')).features.map((feature) => {
    const governorate = names.get(feature.properties.ADM1_PCODE)
    if (!governorate) throw new Error(`no governorate for ${feature.properties.ADM1_PCODE}`)
    // A MultiPolygon (Tartus and its islands) is labelled on its largest part.
    const polygons = feature.geometry.type === 'MultiPolygon' ? feature.geometry.coordinates : [feature.geometry.coordinates]
    const polygon = polygons
      .map((parts) => parts.map((ring) => simplify(ring.map(project), TOLERANCE)))
      .reduce((a, b) => (a[0].length >= b[0].length ? a : b))
    const xs = polygon[0].map(([x]) => x)
    const ys = polygon[0].map(([, y]) => y)
    const box = { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) }
    return { governorate, polygon, box, area: (box.right - box.left) * (box.bottom - box.top) }
  })

  const { halfHeight, padding, markerReach } = GOVERNORATE_LABEL
  const placed = []
  const clearOf = (a, b) =>
    a.right + padding < b.left || b.right + padding < a.left || a.bottom + padding < b.top || b.bottom + padding < a.top

  for (const { governorate, polygon, box } of shapes.sort((a, b) => a.area - b.area)) {
    const text = governorate.name_ar
    const halfWidth = inkWidth(`<text font-size="${GOVERNORATE_LABEL.size}" font-weight="700">${text}</text>`) / 2
    let best = null

    // Search around the governorate, wide enough for a name to sit beside a tiny one.
    const reach = halfWidth + 30
    for (let x = box.left - reach; x <= box.right + reach; x += LABEL_GRID) {
      for (let y = box.top - reach; y <= box.bottom + reach; y += LABEL_GRID) {
        const label = { left: x - halfWidth, right: x + halfWidth, top: y - halfHeight, bottom: y + halfHeight }
        if (label.left < safe.left || label.right > safe.right || label.top < safe.top || label.bottom > safe.bottom) continue
        if (markers.some(([mx, my]) => Math.hypot(Math.max(label.left - mx, 0, mx - label.right), Math.max(label.top - my, 0, my - label.bottom)) < markerReach)) continue
        if (!placed.every((other) => clearOf(label, other.box))) continue

        // Positive inside the governorate (how deep), negative outside (how far).
        // Scored before the costly border check, which only a better spot needs.
        const depth = distanceToRings([x, y], polygon) * (insidePolygon([x, y], polygon) ? 1 : -1)
        if (best && depth <= best.depth) continue

        // Inside Syria, and off its border line by the padding. A centre far
        // enough from the border settles it for the whole box at once.
        if (!insideRing([x, y], mainland)) continue
        if (distanceToRings([x, y], [mainland]) < Math.hypot(halfWidth, halfHeight) + padding) {
          const edge = [
            [label.left, label.top], [x, label.top], [label.right, label.top], [label.right, y],
            [label.right, label.bottom], [x, label.bottom], [label.left, label.bottom], [label.left, y],
          ]
          if (!edge.every((point) => insideRing(point, mainland) && distanceToRings(point, [mainland]) >= padding)) continue
        }

        best = { x, y, depth, box: label }
      }
    }

    if (!best) throw new Error(`no room for the ${governorate.id} label`)
    placed.push({ id: governorate.id, text, ...best })
  }

  return {
    size: GOVERNORATE_LABEL.size,
    labels: placed
      .sort((a, b) => a.id.localeCompare(b.id))
      .map(({ id, text, x, y }) => ({ id, text, x: round(x), y: round(y) })),
  }
}

export async function buildCrossingsMap() {
  const geo = JSON.parse(readFileSync(SOURCE, 'utf8'))
  if (geo.features.length !== 1) {
    throw new Error(`expected one feature in ${SOURCE}, got ${geo.features.length}`)
  }
  const boundary = geo.features[0].geometry
  const { height, projection, project } = equirectangular(FRAME, WIDTH)

  // The mainland is the largest ring; the rest are islets, kept because they
  // cost almost nothing and Arwad is visibly part of the coast.
  const allRings = rings(boundary)
  const mainland = allRings.reduce((a, b) => (a.length >= b.length ? a : b))
  const outline = allRings
    .map((ring) => simplify(ring.map(project), TOLERANCE))
    .filter((ring) => ring.length >= 3)
    .map((ring) => pathOf(ring))
    .join('')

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
  const seaPath = pathOf(simplify(sea, TOLERANCE))

  // The markers are projected at render time; the label search keeps clear of
  // where they will land.
  const { crossings } = JSON.parse(readFileSync(CROSSINGS, 'utf8'))
  const safe = safeArea(height)
  await initFonts()
  const governorates = placeGovernorateLabels({
    project,
    mainland: simplify(mainland.map(project), TOLERANCE),
    safe,
    markers: crossings.map(({ lat, lon }) => project([lon, lat])),
  })

  const countries = countryByDirection()
  const labels = [
    ...LABEL_ANCHORS.map(({ key, lon, lat }) => {
      const text = countries.get(key)
      if (!text) throw new Error(`no crossing names the country on the ${key} border`)
      return { key, text, lon, lat }
    }),
    SEA_LABEL,
  ]

  return {
    comment:
      'Generated by scripts/export-crossings-map.mjs from public/assets/population/syria_border.geojson. Do not edit by hand.',
    width: WIDTH,
    height,
    safe,
    projection,
    outline,
    sea: seaPath,
    labels: labels.map(({ key, text, lon, lat }) => {
      const [x, y] = project([lon, lat])
      return { key, text, x, y }
    }),
    governorates,
    scaleBar: { km: 100, px: round((100 / KM_PER_DEGREE) * projection.scale) },
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(OUT, `${JSON.stringify(await buildCrossingsMap())}\n`)
  console.log(`wrote ${OUT}`)
}
