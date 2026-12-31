// Builds the official districts' polygons (lon/lat) from OCHA COD-AB admin 3,
// regrouped by the reviewed crosswalk in districts.json. Used by
// `scripts/atlas/build-geometry.mjs --districts` and `--report`; it reads the
// gitignored source caches, so the gate never runs it. Its output,
// storage/app/seed_data/atlas/districts.geojson, is committed and is what the
// drawing and the data scripts read.

import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { SNAPSHOT_DIR } from '../fetch-admin-divisions.mjs'
import { SOURCES_DIR } from '../fetch-cod-ab.mjs'
import { areaKm2, polygonsOf, topoFeatures } from './geometry.mjs'
import { featuresOf, runMapshaper } from './mapshaper.mjs'
import { foldName } from './text.mjs'

/**
 * A part of a split sub-district smaller than this (km²) is a disagreement
 * between the two sources' edges, not land of that district: it joins the
 * neighbour it shares the longest edge with.
 */
export const MIN_SPLIT_PART_KM2 = 2
/** Vertex precision of districts.geojson, in degrees (≈ 11 m). */
const PRECISION = 0.0001
/** Light simplification for districts.geojson, in metres (Visvalingam, keep-shapes). */
const SIMPLIFY_METRES = 40

function readJson(path) {
  if (!existsSync(path)) throw new Error(`Missing ${path}; run the fetch scripts first (see scripts/atlas/build-geometry.mjs).`)

  return JSON.parse(readFileSync(path, 'utf8'))
}

const collection = (features) => ({ type: 'FeatureCollection', features })

/** Governorate id by the report's two-digit code and by OCHA's legacy admin-1 pcode. */
function governorateCodes(governorates) {
  return {
    byReportCode: new Map(governorates.map((g) => [g.pcode.slice(2), g.id])),
    byPcode: new Map(governorates.map((g) => [g.pcode, g.id])),
  }
}

/**
 * The official locality polygons of the districts each split names, dissolved
 * per district and cut to the bounding box of the split sub-district. These are
 * the only official polygons the drawing uses, so they are committed
 * (`split-pieces.geojson`) and the 27 MB of maps stay a cache.
 */
export async function buildSplitPieces({ crosswalk, governorates }) {
  const { byReportCode } = governorateCodes(governorates)
  const admin3 = readJson(join(SOURCES_DIR, 'syr_admin3.geojson')).features
  const byName = new Map(crosswalk.districts.map((d) => [`${d.governorate}|${foldName(d.name_ar)}`, d.id]))
  const wanted = new Set(crosswalk.splits.flatMap((split) => split.districts))
  const governoratesWanted = new Set([...wanted].map((id) => id.split('/')[0]))

  const mapsDir = join(SNAPSHOT_DIR, 'maps')
  const localities = []
  for (const name of readdirSync(mapsDir).filter((file) => file.endsWith('.topojson') && !/^(Mohafazat|DAMAS)\./.test(file))) {
    for (const feature of topoFeatures(readJson(join(mapsDir, name)))) {
      const p = feature.properties
      const governorate = byReportCode.get(String(p.Mohafaza_C ?? '').padStart(2, '0'))
      if (!feature.geometry || !governoratesWanted.has(governorate) || !p.Manteka) continue
      const district = byName.get(`${governorate}|${foldName(p.Manteka)}`)
      if (wanted.has(district)) localities.push({ type: 'Feature', properties: { district }, geometry: feature.geometry })
    }
  }

  const pieces = []
  for (const split of crosswalk.splits) {
    const target = admin3.find((f) => f.properties.adm3_srcid === split.admin3)
    if (!target) throw new Error(`Split ${split.admin3} is not an OCHA admin-3 unit`)
    const [minX, minY, maxX, maxY] = boundsOf(target.geometry)
    const pad = 0.02
    const out = await runMapshaper(
      `-i loc.json name=loc -filter "${split.districts.map((id) => `district === '${id}'`).join(' || ')}" ` +
        `-clip bbox=${minX - pad},${minY - pad},${maxX + pad},${maxY + pad} -dissolve2 district -o precision=${PRECISION} out.json`,
      { 'loc.json': collection(localities) },
    )
    for (const feature of featuresOf(out['out.json'])) {
      pieces.push({ type: 'Feature', properties: { admin3: split.admin3, district: feature.properties.district }, geometry: feature.geometry })
    }
    for (const id of split.districts) {
      if (!pieces.some((p) => p.properties.admin3 === split.admin3 && p.properties.district === id)) {
        throw new Error(`No official polygons for ${id} near ${split.admin3}`)
      }
    }
  }

  return collection(pieces)
}

function boundsOf(geometry) {
  let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity]
  for (const [outer] of polygonsOf(geometry)) {
    for (const [x, y] of outer) {
      minX = Math.min(minX, x)
      minY = Math.min(minY, y)
      maxX = Math.max(maxX, x)
      maxY = Math.max(maxY, y)
    }
  }

  return [minX, minY, maxX, maxY]
}

/** Every single polygon of a feature list, as its own feature with the same properties. */
function explode(features) {
  return features.flatMap((f) => polygonsOf(f.geometry).map((coordinates) => ({ type: 'Feature', properties: { ...f.properties }, geometry: { type: 'Polygon', coordinates } })))
}

/** Planar length of a lon/lat line in km (equirectangular at each segment). */
function lineKm(coordinates) {
  let km = 0
  for (let i = 1; i < coordinates.length; i++) {
    const [x0, y0] = coordinates[i - 1]
    const [x1, y1] = coordinates[i]
    const kx = Math.cos((((y0 + y1) / 2) * Math.PI) / 180)
    km += Math.hypot((x1 - x0) * kx, y1 - y0) * 111.32
  }

  return km
}

/** Islets further than this (degrees, ≈ 5 km) from every district are an error, not a coastal rock. */
const MAX_ISLET_REACH = 0.05

/**
 * Gives every fragment (a part with `district: null`) to the district it shares
 * the longest edge with, repeating while a fragment only touches other
 * fragments. An islet that touches nothing (a rock off the coast the border
 * file draws and OCHA does not) goes to the nearest district.
 */
async function absorbFragments(parts) {
  const current = parts.map((f, index) => ({ ...f, properties: { ...f.properties, part: index } }))
  for (let round = 0; round < 10; round++) {
    const fragments = current.filter((f) => f.properties.district === null)
    if (!fragments.length) return current
    const out = await runMapshaper(
      '-i parts.json -clean allow-empty -lines each="a = A ? A.part : null, b = B ? B.part : null" -o lines.json',
      { 'parts.json': collection(current) },
    )
    const byPart = new Map(current.map((f) => [f.properties.part, f]))
    const shared = new Map()
    for (const line of featuresOf(out['lines.json'])) {
      const { a, b } = line.properties
      if (a === null || b === null) continue
      const km = (line.geometry.type === 'MultiLineString' ? line.geometry.coordinates : [line.geometry.coordinates]).reduce((sum, c) => sum + lineKm(c), 0)
      for (const [self, other] of [[a, b], [b, a]]) {
        const district = byPart.get(other)?.properties.district
        if (byPart.get(self)?.properties.district !== null || !district) continue
        if (!shared.has(self)) shared.set(self, new Map())
        shared.get(self).set(district, (shared.get(self).get(district) ?? 0) + km)
      }
    }
    let changed = 0
    for (const fragment of fragments) {
      const options = [...(shared.get(fragment.properties.part) ?? new Map())].sort((x, y) => y[1] - x[1] || x[0].localeCompare(y[0]))
      if (!options.length) continue
      fragment.properties.district = options[0][0]
      changed++
    }
    if (!changed) {
      for (const fragment of fragments) fragment.properties.district = nearestDistrict(fragment, current)
    }
  }
  throw new Error('Fragments did not settle in 10 rounds')
}

/** The district of the part nearest to an isolated fragment, measured vertex to vertex. */
function nearestDistrict(fragment, parts) {
  const points = polygonsOf(fragment.geometry).flatMap(([outer]) => outer)
  let best = { distance: Infinity, district: null }
  for (const part of parts) {
    if (part.properties.district === null) continue
    const [minX, minY, maxX, maxY] = boundsOf(part.geometry)
    if (!points.some(([x, y]) => x > minX - MAX_ISLET_REACH && x < maxX + MAX_ISLET_REACH && y > minY - MAX_ISLET_REACH && y < maxY + MAX_ISLET_REACH)) continue
    for (const [outer] of polygonsOf(part.geometry)) {
      for (const [x, y] of outer) {
        for (const [px, py] of points) {
          const distance = Math.hypot(x - px, y - py)
          if (distance < best.distance) best = { distance, district: part.properties.district }
        }
      }
    }
  }
  if (best.distance > MAX_ISLET_REACH) {
    throw new Error(`A fragment of ${areaKm2(fragment.geometry).toFixed(2)} km² at ${points[0].map((n) => n.toFixed(3)).join(',')} touches no district`)
  }

  return best.district
}

/**
 * The official districts as lon/lat polygons, clipped to the site's border:
 *
 * 1. every OCHA admin-3 polygon goes to its district (districts.json `admin3`);
 * 2. a split sub-district is cut along the official polygons of its districts
 *    (`split-pieces.geojson`); parts under MIN_SPLIT_PART_KM2 and land neither
 *    covers join their longest neighbour;
 * 3. the districts are clipped to the border every drawing on the site uses,
 *    and the slivers of it OCHA leaves out join their longest neighbour, so the
 *    districts cover the outline exactly.
 *
 * Returns the FeatureCollection and a report of what each step moved.
 */
export async function buildDistrictsGeoJson({ crosswalk, governorates, splitPieces, border }) {
  const { byPcode } = governorateCodes(governorates)
  const admin3 = readJson(join(SOURCES_DIR, 'syr_admin3.geojson')).features
  const admin1 = readJson(join(SOURCES_DIR, 'syr_admin1.geojson')).features
  const districtOf = new Map(crosswalk.districts.map((d) => [d.id, d]))
  const splits = new Map(crosswalk.splits.map((s) => [s.admin3, s]))

  // 1. Assign, and hold the crosswalk to OCHA's governorates: a district never
  // takes land OCHA puts in another governorate (governorate edges stay OCHA's).
  const assigned = []
  const toSplit = []
  for (const feature of admin3) {
    const p = feature.properties
    const governorate = byPcode.get(p.adm1_srcid)
    if (splits.has(p.adm3_srcid)) {
      toSplit.push(feature)
      continue
    }
    const id = crosswalk.admin3[p.adm3_srcid]
    if (!id) throw new Error(`OCHA admin 3 ${p.adm3_srcid} is in no district and no split`)
    const district = id === 'damascus' ? { governorate: 'damascus' } : districtOf.get(id)
    if (!district) throw new Error(`${p.adm3_srcid} names an unknown district ${id}`)
    if (district.governorate !== governorate) throw new Error(`${p.adm3_srcid} is in ${governorate} but goes to ${id}`)
    assigned.push({ type: 'Feature', properties: { district: id }, geometry: feature.geometry })
  }

  // 2. Cut each split sub-district along the official polygons.
  const report = { split_parts_absorbed: 0, border_slivers: 0, border_sliver_km2: 0 }
  for (const feature of toSplit) {
    const split = splits.get(feature.properties.adm3_srcid)
    const pieces = splitPieces.features.filter((f) => f.properties.admin3 === split.admin3)
    const out = await runMapshaper(
      '-i a3.json name=a3 -i pieces.json name=pieces ' +
        '-clip target=pieces a3 -clean target=pieces -o cut.json target=pieces ' +
        '-erase target=a3 pieces -o rest.json target=a3',
      { 'a3.json': collection([{ type: 'Feature', properties: {}, geometry: feature.geometry }]), 'pieces.json': collection(pieces) },
    )
    const parts = explode(featuresOf(out['cut.json'])).map((f) => ({ ...f, properties: { district: f.properties.district } }))
    for (const part of parts) {
      if (areaKm2(part.geometry) < MIN_SPLIT_PART_KM2) {
        part.properties.district = null
        report.split_parts_absorbed++
      }
    }
    const rest = explode(featuresOf(out['rest.json'])).map((f) => ({ ...f, properties: { district: null } }))
    report.split_parts_absorbed += rest.length
    const settled = await absorbFragments([...parts, ...rest])
    for (const part of settled) {
      if (!split.districts.includes(part.properties.district)) {
        throw new Error(`A part of ${split.admin3} joined ${part.properties.district}, which the split does not name`)
      }
      assigned.push({ type: 'Feature', properties: { district: part.properties.district }, geometry: part.geometry })
    }
  }

  // Each governorate's districts must make up OCHA's governorate.
  const byGovernorate = new Map()
  for (const f of assigned) {
    const g = f.properties.district === 'damascus' ? 'damascus' : districtOf.get(f.properties.district).governorate
    byGovernorate.set(g, (byGovernorate.get(g) ?? 0) + areaKm2(f.geometry))
  }
  for (const f of admin1) {
    const id = byPcode.get(f.properties.adm1_srcid)
    const ocha = areaKm2(f.geometry)
    const ours = byGovernorate.get(id) ?? 0
    if (Math.abs(ours / ocha - 1) > 0.001) throw new Error(`${id}: districts cover ${ours.toFixed(1)} km², OCHA's governorate ${ocha.toFixed(1)} km²`)
  }

  // 3. Dissolve, clip to the site's border, and fill the border's slivers.
  const out = await runMapshaper(
    '-i d.json name=d -i border.json name=border ' +
      '-dissolve2 district target=d -clip target=d border -o clipped.json target=d ' +
      '-dissolve2 target=d + name=union -erase target=border union -o slivers.json target=border',
    { 'd.json': collection(assigned), 'border.json': border },
  )
  const clipped = explode(featuresOf(out['clipped.json']))
  const slivers = explode(featuresOf(out['slivers.json'])).map((f) => ({ ...f, properties: { district: null } }))
  report.border_slivers = slivers.length
  report.border_sliver_km2 = Math.round(slivers.reduce((sum, f) => sum + areaKm2(f.geometry), 0) * 10) / 10
  const settled = await absorbFragments([...clipped, ...slivers])

  const final = await runMapshaper(
    `-i parts.json -clean -dissolve2 district -simplify interval=${SIMPLIFY_METRES} keep-shapes -clean ` +
      `-each "id = district, governorate = district === 'damascus' ? 'damascus' : district.split('/')[0], delete district, delete part" ` +
      `-sort id -o precision=${PRECISION} out.json`,
    { 'parts.json': collection(settled) },
  )
  const features = featuresOf(final['out.json'])
  const expected = ['damascus', ...crosswalk.districts.map((d) => d.id)].sort()
  const got = features.map((f) => f.properties.id).sort()
  if (JSON.stringify(got) !== JSON.stringify(expected)) throw new Error(`districts.geojson has ${got.length} districts, expected ${expected.length}`)

  return { geojson: collection(features), report }
}

/**
 * Official area of each district from the report's locality polygons, and the
 * drawn district's area outside the official steppe. The steppe (localities
 * with no district) belongs to no district in the official records but to one
 * in OCHA's, so the comparison leaves it out. Written to `official-areas.json`;
 * the geometry test holds each district to ±10 % unless districts.json gives
 * an `area_note`.
 */
export async function compareOfficialAreas({ crosswalk, governorates, districts }) {
  const { byReportCode } = governorateCodes(governorates)
  const byName = new Map(crosswalk.districts.map((d) => [`${d.governorate}|${foldName(d.name_ar)}`, d.id]))
  const mapsDir = join(SNAPSHOT_DIR, 'maps')
  const official = new Map()
  const steppe = []
  for (const name of readdirSync(mapsDir).filter((file) => file.endsWith('.topojson') && !/^(Mohafazat|DAMAS)\./.test(file))) {
    for (const feature of topoFeatures(readJson(join(mapsDir, name)))) {
      if (!feature.geometry) continue
      const p = feature.properties
      if (!p.Manteka) {
        steppe.push({ type: 'Feature', properties: {}, geometry: feature.geometry })
        continue
      }
      const id = byName.get(`${byReportCode.get(String(p.Mohafaza_C ?? '').padStart(2, '0'))}|${foldName(p.Manteka)}`)
      if (id) official.set(id, (official.get(id) ?? 0) + areaKm2(feature.geometry))
    }
  }
  const out = await runMapshaper(
    '-i d.json name=d -i steppe.json name=steppe -dissolve2 target=steppe -erase target=d steppe -o out.json target=d',
    { 'd.json': districts, 'steppe.json': collection(steppe) },
  )
  const outside = new Map()
  for (const f of featuresOf(out['out.json'])) outside.set(f.properties.id, (outside.get(f.properties.id) ?? 0) + areaKm2(f.geometry))

  const result = {}
  for (const feature of districts.features) {
    const { id } = feature.properties
    if (id === 'damascus') continue
    result[id] = {
      official_km2: Math.round(official.get(id) ?? 0),
      drawn_km2: Math.round(areaKm2(feature.geometry)),
      drawn_outside_steppe_km2: Math.round(outside.get(id) ?? 0),
    }
  }

  return result
}
