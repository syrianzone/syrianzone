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
// The frame, the sea, the neighbours' names, the label search and the scale
// bar are shared with the /atlas drawing (`scripts/lib/syria-drawing.mjs`).

import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { equirectangular, pathOf, rings, round, simplify } from './lib/geo.mjs'
import { FRAME, WIDTH, neighbourLabels, placeLabels, safeArea, scaleBar, seaPath } from './lib/syria-drawing.mjs'
import { init as initFonts } from './og/lib/engine.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const SOURCE = join(ROOT, 'public', 'assets', 'population', 'syria_border.geojson')
const CROSSINGS = join(ROOT, 'resources', 'data', 'crossings.json')
const GOVERNORATE_SHAPES = join(ROOT, 'public', 'assets', 'population', 'syr_admin1_opt.geojson')
const GOVERNORATE_NAMES = join(ROOT, 'resources', 'data', 'governorates.json')
const OUT = join(ROOT, 'resources', 'data', 'crossings-map.json')

/** Douglas-Peucker tolerance in projected px. 1000px wide makes 1px invisible. */
const TOLERANCE = 1

/**
 * Governorate names: set inside Syria, a size below the neighbours' and in the
 * site font, so they read as the second level of the drawing. `size` is the
 * font size in drawing units; `padding` is the clear space kept around each
 * name, and `markerReach` the space a marker and its ring take up.
 */
export const GOVERNORATE_LABEL = { size: 10, halfHeight: 7, padding: 3, markerReach: 14 }
/** The grid, in drawing units, the label search tries anchors on. */
const LABEL_GRID = 2

/**
 * Places the fourteen governorate names (`placeLabels`), clear of every
 * crossing marker. A MultiPolygon (Tartus and its islands) is labelled on its
 * largest part.
 */
function placeGovernorateLabels({ project, mainland, safe, markers }) {
  const names = new Map(JSON.parse(readFileSync(GOVERNORATE_NAMES, 'utf8')).map((g) => [g.pcode, g]))
  const items = JSON.parse(readFileSync(GOVERNORATE_SHAPES, 'utf8')).features.map((feature) => {
    const governorate = names.get(feature.properties.ADM1_PCODE)
    if (!governorate) throw new Error(`no governorate for ${feature.properties.ADM1_PCODE}`)
    const polygons = feature.geometry.type === 'MultiPolygon' ? feature.geometry.coordinates : [feature.geometry.coordinates]
    const polygon = polygons
      .map((parts) => parts.map((ring) => simplify(ring.map(project), TOLERANCE)))
      .reduce((a, b) => (a[0].length >= b[0].length ? a : b))
    const xs = polygon[0].map(([x]) => x)
    const ys = polygon[0].map(([, y]) => y)
    const box = { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) }
    return { id: governorate.id, text: governorate.name_ar, polygon, box }
  })

  const placed = placeLabels({
    items,
    container: mainland,
    bounds: safe,
    markers,
    style: { ...GOVERNORATE_LABEL, grid: LABEL_GRID, reach: 30 },
  })

  return {
    size: GOVERNORATE_LABEL.size,
    labels: placed.map(({ id, text, x, y }) => ({ id, text, x: round(x), y: round(y) })),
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

  return {
    comment:
      'Generated by scripts/export-crossings-map.mjs from public/assets/population/syria_border.geojson. Do not edit by hand.',
    width: WIDTH,
    height,
    safe,
    projection,
    outline,
    sea: seaPath(mainland, project, TOLERANCE),
    labels: neighbourLabels(project),
    governorates,
    scaleBar: scaleBar(projection),
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(OUT, `${JSON.stringify(await buildCrossingsMap())}\n`)
  console.log(`wrote ${OUT}`)
}
