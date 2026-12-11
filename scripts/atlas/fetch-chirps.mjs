// Gives the 22 districts the 2025 division changed rainfall figures of their
// own, from CHIRPS, instead of their parent's (doc 04 § E).
//
//   node scripts/atlas/fetch-chirps.mjs
//
// Run after fetch-rainfall.mjs. For the newest rainfall snapshot (dekad D) it
// writes:
//   storage/app/seed_data/atlas/sources/chirps/<file>.json            each dekad's cells over Syria (gitignored cache)
//   storage/app/seed_data/atlas/rainfall/D/chirps-districts.csv       every district's figures (committed)
//   storage/app/seed_data/atlas/rainfall/D/chirps.json                where they come from, and the check (committed)
//
// For every official district, every OCHA district and every governorate it
// takes the mean of the CHIRPS v2.0 cells (0.05°) whose centres fall inside,
// summed over the season's dekads (from 1 September to D), over the same
// dekads of WFP's baseline years (the normal, lib/chirps.mjs NORMAL_YEARS),
// and the last nine dekads against their normal. Dekads from the snapshot's
// `prelim_from` on are CHIRPS preliminary.
//
// CHIRPS gives the shape, WFP the level: a district's figure is its own CHIRPS
// figure scaled by WFP's figure over our CHIRPS figure for its parent, the
// OCHA district it is mostly made of (or its governorate, where WFP has no
// figure for that district: Banyas). So a new district reads like its
// neighbours, which come from WFP, while keeping the rain that falls on it.
// The scaling is needed for rainfall against normal: WFP's `r3q` is not the
// ratio of its own published means (Menbij, 21 November 2026: r3h/r3h_avg is
// 148.5 %, r3q 143.2 %), so a plain ratio of ours would read up to 20 points
// wetter than WFP's in the dry east.
//
// The check, on the unscaled figures: the 48 districts that map 1:1 to an OCHA
// district must be within 5 % (or 2 mm) of WFP's season total and normal for
// that district, or the cell method is not WFP's and the run fails. (21
// November 2026: the worst season total is Tall Kalakh's, 3.0 %, a coastal
// district of 15 cells; the worst normal 4.4 %, al-Mayadin.)
//
// The first run reads about 300 dekads (30 normal years); the CHC answers
// bursts with HTTP 429, so it takes an hour or more. Final dekads are cached,
// so later runs read only what is new.
// Data: https://www.chc.ucsb.edu/data/chirps (CHIRPS v2.0, public domain).

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { newestSnapshot } from './check-freshness.mjs'
import { RAINFALL_DIR } from './fetch-rainfall.mjs'
import { CHC, LANDING_URL, NORMAL_YEARS, cellsOf, chirpsReader, dekadsBefore, finalUrl, meanOver, prelimUrl } from './lib/chirps.mjs'
import { today, writeJson } from './lib/hdx.mjs'
import { dekadsBetween } from './lib/rainfall.mjs'
import { csvLine, parseCsv } from './lib/text.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const ATLAS = join(ROOT, 'storage', 'app', 'seed_data', 'atlas')
const CACHE_DIR = join(ATLAS, 'sources', 'chirps')

export const COLUMNS = ['district_id', 'parent', 'cells', 'season_mm', 'season_normal_mm', 'pct_normal', 'chirps_season_mm', 'chirps_normal_mm', 'chirps_pct_normal']

/** How far a 1:1 district may be from WFP's figure before the run fails. */
export const TOLERANCE = { percent: 5, mm: 2 }

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))

/** A dekad's cells, from the cache or the CHC. Preliminary dekads are never cached: CHC replaces them. */
function cachedReader() {
  const reader = chirpsReader()
  mkdirSync(CACHE_DIR, { recursive: true })

  return async (url, { cache }) => {
    const path = join(CACHE_DIR, `${url.split('/').pop()}.json`)
    if (cache && existsSync(path)) {
      const window = readJson(path)
      return { ...window, values: Float32Array.from(window.values, (v) => (v === null ? Number.NaN : v)) }
    }
    const window = await reader.readWindow(url)
    if (cache) writeFileSync(path, JSON.stringify({ ...window, values: Array.from(window.values, (v) => (Number.isNaN(v) ? null : v)) }))

    return window
  }
}

/** WFP's own figures per unit (`1:SY02`, `2:SY0205`): the season's sums and the newest dekad's r3q. */
export function wfpUnits(rows) {
  const out = new Map()
  for (const row of rows) {
    const key = `${row.adm_level}:${row.PCODE}`
    const unit = out.get(key) ?? { season: 0, normal: 0, latest: '', r3q: null }
    unit.season += Number(row.rfh)
    unit.normal += Number(row.rfh_avg)
    if (row.date > unit.latest) {
      unit.latest = row.date
      unit.r3q = Number(row.r3q)
    }
    out.set(key, unit)
  }

  return out
}

/** The 1:1 districts with our unscaled figures against WFP's, worst first; `off` beyond TOLERANCE. */
export function compareWithWfp(ours, wfp, crosswalk) {
  const apart = (mine, theirs) => {
    const mm = Math.abs(mine - theirs)
    return { mm, percent: theirs > 0 ? (mm / theirs) * 100 : 0 }
  }
  const rows = []
  for (const district of crosswalk.districts) {
    const theirs = wfp.get(`2:${district.ocha_pcode}`)
    const mine = ours.get(district.id)
    if (district.status !== '1:1' || !theirs || !mine) continue
    const season = apart(mine.season_mm, theirs.season)
    const normal = apart(mine.season_normal_mm, theirs.normal)
    const off = (x) => x.percent > TOLERANCE.percent && x.mm > TOLERANCE.mm
    rows.push({ id: district.id, ours: mine.season_mm, theirs: theirs.season, percent: season.percent, normalPercent: normal.percent, off: off(season) || off(normal) })
  }

  return rows.sort((a, b) => Math.max(b.percent, b.normalPercent) - Math.max(a.percent, a.normalPercent))
}

/**
 * Each changed district's parent among WFP's units: the OCHA district that
 * gives it the most area through the crosswalk's sub-districts (a split one
 * counting for each side), or its governorate when WFP has no figure for it.
 */
export function parentsOf(crosswalk, admin3Rows, governoratePcode, wfp) {
  const area = new Map(admin3Rows.map((row) => [row.pcode, [row.adm2_pcode, Number(row.area_km2)]]))
  const shares = new Map()
  const add = (district, pcode) => {
    const [adm2, km2] = area.get(pcode) ?? [pcode.slice(0, 6), 0]
    if (!shares.has(district)) shares.set(district, new Map())
    shares.get(district).set(adm2, (shares.get(district).get(adm2) ?? 0) + km2)
  }
  for (const [pcode, district] of Object.entries(crosswalk.admin3)) add(district, pcode)
  for (const split of crosswalk.splits) for (const district of split.districts) if (crosswalk.admin3[split.admin3] !== district) add(district, split.admin3)

  const parents = new Map()
  for (const district of crosswalk.districts) {
    const ranked = [...(shares.get(district.id) ?? new Map())].sort((a, b) => b[1] - a[1])
    const adm2 = district.status === '1:1' ? district.ocha_pcode : ranked[0]?.[0]
    parents.set(district.id, adm2 && wfp.has(`2:${adm2}`) ? `2:${adm2}` : `1:${governoratePcode[district.governorate]}`)
  }

  return parents
}

async function main() {
  const snapshot = newestSnapshot(RAINFALL_DIR)
  if (!snapshot) throw new Error('No rainfall snapshot: run fetch-rainfall.mjs first')
  const { season } = snapshot.provenance
  const latest = season.latest_dekad
  const prelimFrom = season.prelim_from ?? '9999-99-99'
  const seasonDekads = dekadsBetween(season.start, latest)
  const r3Dekads = Array.from({ length: 9 }, (_, i) => dekadsBefore(latest, 8 - i))
  const dekads = [...new Set([...r3Dekads, ...seasonDekads])].sort()

  const crosswalk = readJson(join(ATLAS, 'districts.json'))
  const governorates = readJson(join(ROOT, 'resources', 'data', 'governorates.json'))
  const governoratePcode = Object.fromEntries(governorates.map((g) => [g.id, g.pcode]))
  const wfp = wfpUnits(parseCsv(readFileSync(join(RAINFALL_DIR, snapshot.name, 'rainfall.csv'), 'utf8')))
  const parents = parentsOf(crosswalk, parseCsv(readFileSync(join(ATLAS, 'cod-ab', 'admin3.csv'), 'utf8')), governoratePcode, wfp)

  // The zones: the official districts, and WFP's units (OCHA districts and governorates) to scale them by.
  const cod = (level) => {
    const path = join(ATLAS, 'sources', 'cod-ab', `syr_admin${level}.geojson`)
    if (!existsSync(path)) throw new Error(`Missing ${path}: run node scripts/atlas/fetch-cod-ab.mjs first`)
    return readJson(path).features.map((feature) => ({ ...feature, properties: { id: `${level}:${feature.properties[`adm${level}_srcid`]}` } }))
  }
  const zones = [...readJson(join(ATLAS, 'districts.geojson')).features, ...cod(1), ...cod(2)]
  const read = cachedReader()

  // This season: final where the CHC has it and WFP treats it as final, preliminary from prelim_from.
  let cells = null
  const now = new Map()
  const sources = []
  for (const date of dekads) {
    const prelim = date >= prelimFrom
    let window
    try {
      window = await read(prelim ? prelimUrl(date) : finalUrl(date), { cache: !prelim })
    } catch (error) {
      if (prelim) throw error
      window = await read(prelimUrl(date), { cache: false })
    }
    cells ??= cellsOf(zones, window)
    now.set(date, new Map([...cells].map(([id, list]) => [id, meanOver(window.values, list)])))
    sources.push({ dekad: date, version: prelim ? 'prelim' : 'final' })
    process.stdout.write(`\r${date} `)
  }

  // The normal of each dekad of the year: its mean over the baseline years.
  const normal = new Map()
  const [from, to] = NORMAL_YEARS
  for (const date of dekads) {
    const sums = new Map()
    for (let year = from; year <= to; year++) {
      const window = await read(finalUrl(`${year}${date.slice(4)}`), { cache: true })
      for (const [id, list] of cells) {
        const mean = meanOver(window.values, list)
        if (!Number.isFinite(mean)) throw new Error(`No CHIRPS cells for ${id} in ${year}${date.slice(4)}: refusing to sum a missing dekad as zero`)
        sums.set(id, (sums.get(id) ?? 0) + mean)
      }
      process.stdout.write(`\rnormal ${date.slice(5)} ${year} `)
    }
    normal.set(date, new Map([...sums].map(([id, sum]) => [id, sum / (to - from + 1)])))
  }
  process.stdout.write('\n')

  const sum = (map, list, id) => list.reduce((total, date) => {
    const value = map.get(date)?.get(id)
    if (!Number.isFinite(value)) throw new Error(`No CHIRPS figure for ${id} on ${date}: refusing to sum a missing dekad as zero`)
    return total + value
  }, 0)
  const ours = new Map()
  for (const [id, list] of cells) {
    const r3Normal = sum(normal, r3Dekads, id)
    ours.set(id, {
      cells: list.length,
      season_mm: sum(now, seasonDekads, id),
      season_normal_mm: sum(normal, seasonDekads, id),
      pct_normal: r3Normal > 0 ? (sum(now, r3Dekads, id) / r3Normal) * 100 : 100,
    })
  }

  const check = compareWithWfp(ours, wfp, crosswalk)
  for (const row of check.slice(0, 5)) {
    console.log(`  ${row.id.padEnd(30)} season ${row.ours.toFixed(1).padStart(6)} mm against WFP's ${row.theirs.toFixed(1).padStart(6)} (${row.percent.toFixed(1)} %), normal ${row.normalPercent.toFixed(1)} % apart`)
  }
  const off = check.filter((row) => row.off)
  if (off.length) throw new Error(`${off.length} of the ${check.length} 1:1 districts are off WFP's own figures: ${off.map((row) => row.id).join(', ')}`)

  // CHIRPS gives the shape, WFP the level: scale each district by its parent's WFP figure over ours.
  const scale = (mine, theirs, parent) => (parent > 0 ? (mine * theirs) / parent : mine)
  const round = (value) => Math.round(value * 100) / 100
  const rows = crosswalk.districts
    .map((district) => {
      const mine = ours.get(district.id)
      const parent = parents.get(district.id)
      const p = ours.get(parent)
      const w = wfp.get(parent)
      return [
        district.id,
        parent.slice(2),
        mine.cells,
        round(scale(mine.season_mm, w.season, p.season_mm)),
        round(scale(mine.season_normal_mm, w.normal, p.season_normal_mm)),
        round(scale(mine.pct_normal, w.r3q, p.pct_normal)),
        round(mine.season_mm),
        round(mine.season_normal_mm),
        round(mine.pct_normal),
      ]
    })
    .sort((a, b) => a[0].localeCompare(b[0], 'en'))

  const out = join(RAINFALL_DIR, snapshot.name)
  writeFileSync(join(out, 'chirps-districts.csv'), `${[csvLine(COLUMNS), ...rows.map(csvLine)].join('\n')}\n`)
  writeJson(join(out, 'chirps.json'), {
    comment: 'Generated by scripts/atlas/fetch-chirps.mjs. Do not edit by hand.',
    product: 'CHIRPS v2.0, dekadal, 0.05°',
    publisher: 'Climate Hazards Center, UC Santa Barbara',
    landing_url: LANDING_URL,
    final_url: `${CHC}/global_dekad_EWX/data/`,
    prelim_url: `${CHC}/prelim/global_dekad/tifs/`,
    licence: 'Public domain (CHIRPS v2.0)',
    method: 'mean of the cells whose centres fall in the district, summed over dekads, scaled by WFP over CHIRPS for the parent',
    // Which WFP snapshot these figures were calibrated against: the importer
    // refuses a sidecar whose input digest is not the snapshot's.
    wfp: { version: snapshot.name, sha256: snapshot.provenance.sha256 ?? null },
    season: { start: season.start, latest_dekad: latest, dekads: seasonDekads.length },
    three_months: { from: r3Dekads[0], to: latest },
    normal_years: NORMAL_YEARS,
    dekads: sources,
    retrieved_at: today(),
    check: {
      against: 'WFP admin-2 season totals and normals of the 1:1 districts, same snapshot, unscaled',
      districts: check.length,
      tolerance: TOLERANCE,
      worst_season_percent: round(Math.max(0, ...check.map((row) => row.percent))),
      worst_normal_percent: round(Math.max(0, ...check.map((row) => row.normalPercent))),
    },
  })
  console.log(`Wrote ${rows.length} districts to ${out}`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`\n${error.message}`)
    process.exit(1)
  })
}
