// Prints the evidence for the OCHA admin 3 → official district crosswalk.
//
//   node scripts/atlas/fetch-cod-ab.mjs                     (once: the OCHA polygons)
//   node scripts/atlas/fetch-admin-divisions.mjs --maps     (once: the official locality polygons)
//   node scripts/atlas/crosswalk-admin-divisions.mjs [--json out.json]
//
// `storage/app/seed_data/atlas/districts.json` is reviewed by hand; this script
// only gathers what the reviewer needs. For every OCHA sub-district it samples
// a grid of points (about 1 km apart) and looks each one up in the report's
// locality polygons, so it can say "83 % of this polygon is in the official
// district X, 15 % in Y, 2 % in the steppe". For every official sub-district it
// also tries a match by name inside the same governorate. Then it compares that
// evidence with the crosswalk in districts.json, if one exists, and lists every
// disagreement.
//
// It reads only the gitignored source caches and writes nothing unless --json.

import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { SOURCES_DIR } from './fetch-cod-ab.mjs'
import { SNAPSHOT_DIR } from './fetch-admin-divisions.mjs'
import { isDisplacedUnit } from './lib/admin-divisions.mjs'
import { polygonIndex, polygonsOf, topoFeatures } from './lib/geometry.mjs'
import { foldName, parseCsv } from './lib/text.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const DISTRICTS = join(ROOT, 'storage', 'app', 'seed_data', 'atlas', 'districts.json')
/** Grid step in degrees: about 1 km. */
const STEP = 0.01

function load(path) {
  if (!existsSync(path)) throw new Error(`Missing ${path}; run the fetch scripts first (see the header).`)

  return JSON.parse(readFileSync(path, 'utf8'))
}

/** The official districts and sub-districts from the locality tables, keyed by governorate code. */
export function officialUnits(localities) {
  const byGovernorate = new Map()
  for (const row of localities) {
    if (isDisplacedUnit(row) || !row.Manteka || !row.Nahia) continue
    const code = row.governorate_code
    if (!byGovernorate.has(code)) byGovernorate.set(code, new Map())
    const districts = byGovernorate.get(code)
    if (!districts.has(row.Manteka)) districts.set(row.Manteka, new Set())
    districts.get(row.Manteka).add(row.Nahia)
  }

  return byGovernorate
}

/** Sample points inside a polygon set: a grid, or one interior vertex average for a small one. */
function samples(geometry) {
  const points = []
  for (const polygon of polygonsOf(geometry)) {
    const outer = polygon[0]
    let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity]
    for (const [x, y] of outer) {
      minX = Math.min(minX, x)
      minY = Math.min(minY, y)
      maxX = Math.max(maxX, x)
      maxY = Math.max(maxY, y)
    }
    const index = polygonIndex([{ geometry: { type: 'Polygon', coordinates: polygon } }])
    for (let x = Math.ceil(minX / STEP) * STEP; x <= maxX; x += STEP) {
      for (let y = Math.ceil(minY / STEP) * STEP; y <= maxY; y += STEP) {
        if (index.lookup([x, y]).length) points.push([x, y])
      }
    }
  }

  return points
}

function share(counts, total) {
  return Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .map(([key, n]) => ({ key, share: Math.round((n / total) * 1000) / 10 }))
}

function main() {
  const jsonOut = process.argv.includes('--json') ? process.argv[process.argv.indexOf('--json') + 1] : null
  const ocha = load(join(SOURCES_DIR, 'syr_admin3.geojson')).features
  const localities = parseCsv(readFileSync(join(SNAPSHOT_DIR, 'localities.csv'), 'utf8'))
  const official = officialUnits(localities)

  // Folded name → canonical table name, per governorate, so a map's spelling resolves to the table's.
  const canonical = new Map()
  for (const [code, districts] of official) {
    for (const [district, nahiyas] of districts) {
      canonical.set(`${code}|d|${foldName(district)}`, district)
      for (const nahia of nahiyas) canonical.set(`${code}|n|${foldName(district)}|${foldName(nahia)}`, nahia)
    }
  }

  const mapsDir = join(SNAPSHOT_DIR, 'maps')
  const localityFeatures = readdirSync(mapsDir)
    .filter((name) => name.endsWith('.topojson') && !/^(Mohafazat|DAMAS)\./.test(name))
    .flatMap((name) => topoFeatures(load(join(mapsDir, name))))
  const index = polygonIndex(localityFeatures)

  const officialKey = (feature) => {
    const p = feature.properties
    const code = String(p.Mohafaza_C ?? '').padStart(2, '0')
    const district = canonical.get(`${code}|d|${foldName(p.Manteka)}`) ?? (p.Manteka ? `?${p.Manteka}` : '')
    if (!district) return `${code}|(steppe)`
    const nahia = canonical.get(`${code}|n|${foldName(district)}|${foldName(p.Nahia)}`) ?? `?${p.Nahia}`

    return `${code}|${district}|${nahia}`
  }

  // OCHA admin 3 → shares of official districts and sub-districts.
  const evidence = []
  for (const feature of ocha) {
    const p = feature.properties
    const points = samples(feature.geometry)
    const districts = {}
    const subdistricts = {}
    for (const point of points) {
      const hit = index.lookup(point)[0]
      const key = hit ? officialKey(hit) : 'none'
      const district = key.split('|').slice(0, 2).join('|')
      districts[district] = (districts[district] ?? 0) + 1
      subdistricts[key] = (subdistricts[key] ?? 0) + 1
    }
    evidence.push({
      pcode: p.adm3_srcid,
      name_ar: p.adm3_name1,
      name_en: p.adm3_name,
      adm2: p.adm2_srcid,
      adm2_name: p.adm2_name,
      governorate_code: p.adm1_srcid.slice(2),
      samples: points.length,
      districts: share(districts, points.length || 1),
      subdistricts: share(subdistricts, points.length || 1).slice(0, 4),
    })
  }

  // Official sub-district → OCHA admin 3 by folded name, inside the same governorate.
  const nameMatches = []
  for (const [code, districts] of official) {
    for (const [district, nahiyas] of districts) {
      for (const nahia of nahiyas) {
        const folded = foldName(nahia) || foldName(district)
        const matches = ocha.filter(
          (f) => f.properties.adm1_srcid === `SY${code}` && (foldName(f.properties.adm3_name1) === folded || (/^مركز/.test(nahia) && foldName(f.properties.adm3_name1) === foldName(district))),
        )
        nameMatches.push({ code, district, nahia, matches: matches.map((f) => f.properties.adm3_srcid) })
      }
    }
  }

  const unmatched = nameMatches.filter((m) => m.matches.length === 0)
  console.log(`Official sub-districts matched by name: ${nameMatches.length - unmatched.length} of ${nameMatches.length}`)
  for (const m of unmatched) console.log(`  unmatched  ${m.code} ${m.district} / ${m.nahia}`)

  console.log('\nOCHA sub-districts whose area is not ≥ 90 % in one official district (steppe ignored):')
  for (const e of evidence) {
    const assigned = e.districts.filter((d) => !d.key.endsWith('(steppe)') && d.key !== 'none')
    const total = assigned.reduce((sum, d) => sum + d.share, 0)
    if (!assigned.length || assigned[0].share / total < 0.9) {
      console.log(`  ${e.pcode} ${e.name_ar} (${e.adm2_name}): ${e.districts.map((d) => `${d.key} ${d.share}%`).join(', ')}`)
    }
  }

  if (existsSync(DISTRICTS)) {
    const crosswalk = load(DISTRICTS)
    const nameOf = new Map(crosswalk.districts.map((d) => [d.id, d.name_ar]))
    const splitOf = new Map(crosswalk.splits.map((s) => [s.admin3, s.districts]))
    console.log('\nCrosswalk entries that disagree with the largest official district in the polygon (same governorate):')
    for (const e of evidence) {
      const ids = splitOf.get(e.pcode) ?? [crosswalk.admin3[e.pcode]]
      const top = e.districts.find((d) => d.key.startsWith(`${e.governorate_code}|`) && !d.key.endsWith('(steppe)'))
      if (!top) continue
      const topName = top.key.split('|')[1]
      if (!ids.some((id) => nameOf.get(id) === topName)) {
        console.log(`  ${e.pcode} ${e.name_ar}: crosswalk ${ids.join(' + ')}, polygons say ${top.key} ${top.share}%`)
      }
    }
  }

  if (jsonOut) writeFileSync(jsonOut, `${JSON.stringify({ evidence, nameMatches }, null, 1)}\n`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main()
