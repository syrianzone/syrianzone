// Draws the /atlas map: the 14 governorates and the 70 official districts,
// projected once into the same frame as /crossings (docs/plans/atlas-revamp/02).
//
//   node scripts/atlas/build-geometry.mjs              the drawing, from the committed districts.geojson
//   node scripts/atlas/build-geometry.mjs --districts  first rebuild districts.geojson from OCHA COD-AB
//   node scripts/atlas/build-geometry.mjs --report     also re-cut split-pieces.geojson and official-areas.json
//                                                      from the report's maps
//
// `--districts` needs `node scripts/atlas/fetch-cod-ab.mjs`; `--report` also
// needs `node scripts/atlas/fetch-admin-divisions.mjs --maps`. Both caches are
// gitignored, so the gate checks only the last step, which reads committed
// files: `scripts/atlas/build-geometry.test.ts` fails when a drawing is stale.
//
// Writes:
//   resources/data/atlas-map.json                       governorates, outline, sea, names (in the SSR HTML)
//   resources/data/atlas-districts.json                 district fills, lines and focus-mode names (a lazy chunk)
//   storage/app/seed_data/atlas/districts.geojson       lon/lat districts for the data scripts (never shipped)
//   storage/app/seed_data/atlas/admin-divisions/<date>/split-pieces.geojson, official-areas.json   (--report)

import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { compactPathOf, equirectangular, rings, round, simplify } from '../lib/geo.mjs'
import { FRAME, PANE_ASPECT, WIDTH, neighbourLabels, placeLabels, safeArea, scaleBar, seaPath } from '../lib/syria-drawing.mjs'
import { init as initFonts } from '../og/lib/engine.mjs'
import { SNAPSHOT_DIR } from './fetch-admin-divisions.mjs'
import { polygonsOf } from './lib/geometry.mjs'
import { featuresOf, runMapshaper } from './lib/mapshaper.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const ATLAS = join(ROOT, 'storage', 'app', 'seed_data', 'atlas')
export const PATHS = {
  border: join(ROOT, 'public', 'assets', 'population', 'syria_border.geojson'),
  governorates: join(ROOT, 'resources', 'data', 'governorates.json'),
  crosswalk: join(ATLAS, 'districts.json'),
  districtsGeoJson: join(ATLAS, 'districts.geojson'),
  splitPieces: join(SNAPSHOT_DIR, 'split-pieces.geojson'),
  officialAreas: join(SNAPSHOT_DIR, 'official-areas.json'),
  map: join(ROOT, 'resources', 'data', 'atlas-map.json'),
  districts: join(ROOT, 'resources', 'data', 'atlas-districts.json'),
}

/**
 * Visvalingam simplification of the drawing, in metres of effective size:
 * about a third of a drawing unit (1 unit ≈ 1 km at 1000 wide), so a focused
 * governorate still reads smooth at its zoom. `keep-shapes` keeps Damascus and
 * the smallest districts from collapsing.
 */
const SIMPLIFY_METRES = 300
/** Douglas-Peucker tolerance for the sea, in drawing units: the same as /crossings. */
const SEA_TOLERANCE = 1
/** Douglas-Peucker tolerance of the shapes the name search measures, in on-screen drawing units. */
const LABEL_TOLERANCE = 0.5

/** Governorate names: the /crossings size and rules, with no markers to avoid. */
export const GOVERNORATE_LABEL = { size: 10, halfHeight: 7, padding: 3, grid: 2, reach: 30, refine: 4 }
/**
 * District names, set only when their governorate is focused. `size` is the
 * on-screen size against a governorate name's 10 at the national view; each
 * district's stored size, and the rest of its search, is divided by its
 * governorate's zoom, so every focused name reads the same.
 */
export const DISTRICT_LABEL = { size: 9 }
/** Focus boxes: the governorate's box padded by `padding` (a share of it), and never zoomed in more than `maxZoom`. */
export const FOCUS = { padding: 0.08, maxZoom: 8 }

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))

/** A projected line with consecutive duplicates (after rounding) removed. */
function projectLine(line, project) {
  const points = []
  for (const point of line.map(project)) {
    const last = points[points.length - 1]
    if (!last || last[0] !== point[0] || last[1] !== point[1]) points.push(point)
  }

  return points
}

/** A projected ring, open (the path's Z closes it), with consecutive duplicates removed. */
function projectRing(ring, project) {
  const points = projectLine(ring, project)
  if (points.length > 1 && points[0][0] === points[points.length - 1][0] && points[0][1] === points[points.length - 1][1]) points.pop()

  return points
}

/** A lon/lat Polygon or MultiPolygon as one SVG path; rings too small to draw are dropped. */
function polygonPath(geometry, project) {
  return polygonsOf(geometry)
    .flatMap((polygon) => polygon.map((ring) => projectRing(ring, project)))
    .filter((ring) => ring.length >= 3)
    .map((ring) => compactPathOf(ring))
    .join('')
}

/**
 * Lines as one SVG path, joining pieces end to start where they meet so the
 * path has as few `M` as the topology allows.
 */
function linesPath(lines, project) {
  const pieces = lines
    .flatMap((geometry) => (geometry.type === 'MultiLineString' ? geometry.coordinates : [geometry.coordinates]))
    .map((line) => projectLine(line, project))
    .filter((line) => line.length >= 2)
  const key = ([x, y]) => `${x} ${y}`
  const chains = []
  const used = new Array(pieces.length).fill(false)
  const byStart = new Map()
  const byEnd = new Map()
  pieces.forEach((piece, index) => {
    if (!byStart.has(key(piece[0]))) byStart.set(key(piece[0]), [])
    byStart.get(key(piece[0])).push(index)
    if (!byEnd.has(key(piece[piece.length - 1]))) byEnd.set(key(piece[piece.length - 1]), [])
    byEnd.get(key(piece[piece.length - 1])).push(index)
  })
  const take = (candidates) => candidates?.find((index) => !used[index])
  for (let i = 0; i < pieces.length; i++) {
    if (used[i]) continue
    used[i] = true
    let chain = [...pieces[i]]
    for (let next = take(byStart.get(key(chain[chain.length - 1]))); next !== undefined; next = take(byStart.get(key(chain[chain.length - 1])))) {
      used[next] = true
      chain = chain.concat(pieces[next].slice(1))
    }
    for (let previous = take(byEnd.get(key(chain[0]))); previous !== undefined; previous = take(byEnd.get(key(chain[0])))) {
      used[previous] = true
      chain = pieces[previous].slice(0, -1).concat(chain)
    }
    chains.push(chain)
  }

  return chains.map((chain) => compactPathOf(chain, false)).join('')
}

/** The bounding box of projected rings. */
function boxOf(rings) {
  const xs = rings.flatMap((ring) => ring.map(([x]) => x))
  const ys = rings.flatMap((ring) => ring.map(([, y]) => y))

  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) }
}

/**
 * The polygon a name is placed in: the largest part ([outer, ...holes]) of a
 * projected shape, simplified by `tolerance` drawing units. A name's box is
 * many units wide, so the search needs the shape, not every vertex of it.
 */
function largestPolygon(geometry, project, tolerance) {
  return polygonsOf(geometry)
    .map((polygon) => polygon.map((ring) => simplify(projectRing(ring, project), tolerance)))
    .reduce((a, b) => (a[0].length >= b[0].length ? a : b))
}

/**
 * The box focus mode moves the drawing to: the governorate's box padded by
 * FOCUS.padding, widened to the pane aspects the drawing is laid out for, no
 * smaller than FOCUS.maxZoom allows, and kept inside the drawing.
 */
function focusBox(box, safe, height) {
  const padX = (box.right - box.left) * FOCUS.padding
  const padY = (box.bottom - box.top) * FOCUS.padding
  let w = box.right - box.left + 2 * padX
  let h = box.bottom - box.top + 2 * padY
  const minW = (safe.right - safe.left) / FOCUS.maxZoom
  const minH = (safe.bottom - safe.top) / FOCUS.maxZoom
  if (w < minW && h < minH) {
    const grow = Math.min(minW / w, minH / h)
    w *= grow
    h *= grow
  }
  if (w / h < PANE_ASPECT.min) w = h * PANE_ASPECT.min
  if (w / h > PANE_ASPECT.max) h = w / PANE_ASPECT.max
  const cx = (box.left + box.right) / 2
  const cy = (box.top + box.bottom) / 2
  const x = Math.min(Math.max(cx - w / 2, 0), WIDTH - w)
  const y = Math.min(Math.max(cy - h / 2, 0), height - h)

  return { x: round(x), y: round(y), w: round(w), h: round(h) }
}

/** How much focus mode scales the drawing for a focus box: the box fitted into the safe area. */
export function focusZoom(focus, safe) {
  return Math.min((safe.right - safe.left) / focus.w, (safe.bottom - safe.top) / focus.h)
}

/** The label rules for a focused governorate's district names, in drawing units. */
export function districtLabelStyle(zoom) {
  const size = Math.round((DISTRICT_LABEL.size / zoom) * 100) / 100

  return {
    size,
    halfHeight: (GOVERNORATE_LABEL.halfHeight * size) / GOVERNORATE_LABEL.size,
    padding: GOVERNORATE_LABEL.padding / zoom,
    grid: GOVERNORATE_LABEL.grid / zoom,
    reach: GOVERNORATE_LABEL.reach / zoom,
    refine: GOVERNORATE_LABEL.refine,
  }
}

/**
 * The drawing, from committed inputs only: districts.geojson, the site's
 * border, governorates.json and districts.json. Deterministic, so the test can
 * regenerate it and compare bytes.
 */
export async function buildAtlasDrawing() {
  const governorates = readJson(PATHS.governorates)
  const crosswalk = readJson(PATHS.crosswalk)
  const districtsGeoJson = readJson(PATHS.districtsGeoJson)
  const border = readJson(PATHS.border)
  const { height, projection, project } = equirectangular(FRAME, WIDTH)
  const safe = safeArea(height)

  // One topology for every layer: simplify once, then dissolve and trace lines
  // from the simplified arcs, so fills, lines and outline meet exactly.
  const out = await runMapshaper(
    `-i d.json name=d -simplify interval=${SIMPLIFY_METRES} keep-shapes ` +
      '-dissolve2 governorate target=d + name=g ' +
      '-dissolve2 target=g + name=outline ' +
      '-lines target=d + name=lines each="ga = A ? A.governorate : null, gb = B ? B.governorate : null, da = A ? A.id : null, db = B ? B.id : null" ' +
      '-o precision=0.00001 d.json target=d -o g.json target=g -o outline.json target=outline -o lines.json target=lines',
    { 'd.json': districtsGeoJson },
  )
  const districtFeatures = featuresOf(out['d.json'])
  const governorateFeatures = featuresOf(out['g.json'])
  const outlineGeometry = featuresOf(out['outline.json'])[0].geometry
  const lines = featuresOf(out['lines.json'])

  const governorateLines = lines.filter(({ properties: p }) => p.ga && p.gb && p.ga !== p.gb).map((f) => f.geometry)
  const districtLines = {}
  for (const g of governorates.map((x) => x.id).sort()) {
    const inside = lines.filter(({ properties: p }) => p.ga === g && p.gb === g && p.da !== p.db).map((f) => f.geometry)
    if (inside.length) districtLines[g] = linesPath(inside, project)
  }

  // Names. The container is the drawn mainland, the largest ring of the outline.
  await initFonts()
  const mainland = rings(outlineGeometry)
    .map((ring) => simplify(projectRing(ring, project), LABEL_TOLERANCE))
    .reduce((a, b) => (a.length >= b.length ? a : b))
  const nameOf = new Map(governorates.map((g) => [g.id, g.name_ar]))
  const governorateShapes = governorateFeatures.map((f) => {
    const polygon = largestPolygon(f.geometry, project, LABEL_TOLERANCE)
    return { id: f.properties.governorate, text: nameOf.get(f.properties.governorate), polygon, box: boxOf(polygon), all: f.geometry }
  })
  const governorateLabels = new Map(
    placeLabels({ items: governorateShapes, container: mainland, bounds: safe, style: GOVERNORATE_LABEL }).map((label) => [label.id, label]),
  )

  const districtNames = new Map([['damascus', nameOf.get('damascus')], ...crosswalk.districts.map((d) => [d.id, d.name_ar])])
  const focusOf = new Map()
  for (const shape of governorateShapes) {
    focusOf.set(shape.id, focusBox(boxOf(polygonsOf(shape.all).map((p) => projectRing(p[0], project))), safe, height))
  }

  const districtLabels = new Map()
  for (const shape of governorateShapes) {
    const focus = focusOf.get(shape.id)
    const zoom = focusZoom(focus, safe)
    const style = districtLabelStyle(zoom)
    const items = districtFeatures
      .filter((f) => f.properties.governorate === shape.id)
      .map((f) => {
        const polygon = largestPolygon(f.geometry, project, LABEL_TOLERANCE / zoom)
        return { id: f.properties.id, text: districtNames.get(f.properties.id), polygon, box: boxOf(polygon) }
      })
    // Names stay inside the focused governorate, so none reads as a neighbour's.
    const container = largestPolygon(shape.all, project, LABEL_TOLERANCE / zoom)[0]
    const bounds = { left: focus.x, right: focus.x + focus.w, top: focus.y, bottom: focus.y + focus.h }
    for (const label of placeLabels({ items, container, bounds, style })) {
      districtLabels.set(label.id, { x: round(label.x), y: round(label.y), size: style.size })
    }
  }

  const order = governorates.map((g) => g.id).sort()
  const map = {
    comment:
      'Generated by scripts/atlas/build-geometry.mjs from storage/app/seed_data/atlas/districts.geojson (OCHA COD-AB admin 3 regrouped into the official districts) and public/assets/population/syria_border.geojson. Do not edit by hand.',
    width: WIDTH,
    height,
    safe,
    projection,
    outlineBounds: boxOf(rings(outlineGeometry).map((ring) => projectRing(ring, project))),
    outline: polygonPath(outlineGeometry, project),
    sea: seaPath(rings(border.features[0].geometry).reduce((a, b) => (a.length >= b.length ? a : b)), project, SEA_TOLERANCE),
    neighbours: neighbourLabels(project),
    governorates: order.map((id) => {
      const feature = governorateFeatures.find((f) => f.properties.governorate === id)
      if (!feature) throw new Error(`no governorate shape for ${id}`)
      const label = governorateLabels.get(id)
      return { id, d: polygonPath(feature.geometry, project), label: { x: round(label.x), y: round(label.y) }, focus: focusOf.get(id) }
    }),
    governorateLabel: { size: GOVERNORATE_LABEL.size },
    governorateLines: linesPath(governorateLines, project),
    scaleBar: scaleBar(projection),
  }
  const districts = {
    comment: map.comment,
    districts: districtFeatures
      .map((f) => ({ id: f.properties.id, governorate: f.properties.governorate, d: polygonPath(f.geometry, project), label: districtLabels.get(f.properties.id) }))
      .sort((a, b) => a.id.localeCompare(b.id)),
    districtLines,
  }

  return { map, districts }
}

/** The JSON text each generated file is written as. */
export const serialise = (value) => `${JSON.stringify(value)}\n`

async function main() {
  const args = new Set(process.argv.slice(2))
  if (args.has('--report') || args.has('--districts')) {
    const { buildDistrictsGeoJson, buildSplitPieces, compareOfficialAreas } = await import('./lib/districts-geometry.mjs')
    const crosswalk = readJson(PATHS.crosswalk)
    const governorates = readJson(PATHS.governorates)
    if (args.has('--report')) {
      writeFileSync(PATHS.splitPieces, serialise(await buildSplitPieces({ crosswalk, governorates })))
      console.log(`wrote ${PATHS.splitPieces}`)
    }
    const { geojson, report } = await buildDistrictsGeoJson({
      crosswalk,
      governorates,
      splitPieces: readJson(PATHS.splitPieces),
      border: readJson(PATHS.border),
    })
    writeFileSync(PATHS.districtsGeoJson, serialise(geojson))
    console.log(`wrote ${PATHS.districtsGeoJson}`, report)
    if (args.has('--report')) {
      const areas = await compareOfficialAreas({ crosswalk, governorates, districts: geojson })
      writeFileSync(
        PATHS.officialAreas,
        `${JSON.stringify({ comment: 'Generated by scripts/atlas/build-geometry.mjs --report. Official area from the report’s locality polygons; drawn area from districts.geojson, with and without the official steppe. Do not edit by hand.', districts: areas }, null, 1)}\n`,
      )
      console.log(`wrote ${PATHS.officialAreas}`)
    }
  }

  const { map, districts } = await buildAtlasDrawing()
  writeFileSync(PATHS.map, serialise(map))
  writeFileSync(PATHS.districts, serialise(districts))
  console.log(`wrote ${PATHS.map} and ${PATHS.districts}`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error)
    process.exit(1)
  })
}
