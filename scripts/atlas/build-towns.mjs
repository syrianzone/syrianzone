// Joins IOM's survey, OCHA's Arabic place names and the monthly night lights
// into the figures of /atlas/my-town.
//
//   node scripts/atlas/build-towns.mjs
//
// Reads committed files only, so `build-towns.test.ts` can check that the
// page's data is fresh. Writes:
//   resources/data/atlas-my-town.json   national figures and how to read the light (ships with the page)
//   resources/data/atlas-towns.json     one row per town (a lazy chunk)
//   resources/data/atlas-top-towns.json the most returned-to towns of every atlas unit
//   public/assets/atlas/nights/octobers-*.bin   one night of every year

import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { unzlibSync, zlibSync } from 'fflate'
import { foldName, parseCsv } from './lib/text.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const ATLAS = join(ROOT, 'storage', 'app', 'seed_data', 'atlas')
const DATA = join(ROOT, 'resources', 'data')
const NIGHTS = join(ROOT, 'public', 'assets', 'atlas', 'nights')
export const PATHS = {
  page: join(DATA, 'atlas-my-town.json'),
  towns: join(DATA, 'atlas-towns.json'),
  top: join(DATA, 'atlas-top-towns.json'),
}

/** The survey counts returns from this month on. */
export const SINCE = '2024-12'
/** The month the map shows of every year: the newest one published, so that the years compare. */
const MONTH = 10
/** A light came back only after this many dark months in a row. */
const MIN_DARK = 24
/** One cloudy or bright month proves nothing: lit and dark are read from the middle of six. */
const WINDOW = 6
/** …and it is back only if it is this much of what it was in 2012: a flicker is not a return. */
const MIN_BACK = 0.25
/** Kilometres in a degree of latitude. */
const KM_PER_DEGREE = 111.32
/** How many towns an atlas unit lists. */
const TOP = 5

const readText = (path) => readFileSync(path, 'utf8')
const readJson = (path) => JSON.parse(readText(path))
const middle = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]

/** The newest survey round in the repository. */
function currentRound() {
  const rounds = readdirSync(join(ATLAS, 'dtm')).filter((name) => /^round-\d+$/.test(name))

  return rounds.sort((a, b) => Number(a.slice(6)) - Number(b.slice(6))).at(-1)
}

/**
 * A published name as people write it: «خان شيخون - مركز خان شيخون» → «خان
 * شيخون», because the page says where a place is on its own line; «غيطل_غيظل»,
 * two names of one village, → «غيطل / غيظل». `areas` are the folded names of
 * the districts, sub-districts and governorates.
 */
export function placeName(published, areas) {
  const names = published
    .split('_')
    .map((part) => {
      const [, name, area] = /^(.+?)(?:\s+-\s+|-\s+)(.+)$/.exec(part.trim()) ?? []

      return name && (areas.has(foldName(area)) || foldName(area) === foldName(name)) ? name : part.trim()
    })
    .filter((name, i) => name && (i === 0 || !areas.has(foldName(name))))

  return names.join(' / ')
}

/**
 * When a place's light came back, from its monthly radiance (null = no
 * reading): lit in 2012, then dark for at least two years, never dark again
 * since, lit in the newest reading, and over the last six months at least a
 * quarter of what it was in 2012. The six-month windows only settle the state:
 * the month it came back is the first one that is itself lit. Returns that
 * month's index and the number of dark months before it.
 */
export function relight(monthly, threshold) {
  if (monthly.filter((value) => value !== null).length < monthly.length * 0.9) return null
  const values = monthly.map((value) => value ?? 0)
  const before = middle(values.slice(0, 12))
  if (before < threshold) return null
  if (monthly.findLast((value) => value !== null) < threshold || middle(values.slice(-WINDOW)) < before * MIN_BACK) return null
  const dark = values.slice(0, values.length - WINDOW + 1).map((_, i) => middle(values.slice(i, i + WINDOW)) < threshold)
  const last = dark.lastIndexOf(true)
  if (last === -1 || last === dark.length - 1) return null
  const month = values.findIndex((value, i) => i > last && value >= threshold)
  const wentDark = values.findIndex((value, i) => i > dark.lastIndexOf(false, last) && value < threshold)

  return month - wentDark < MIN_DARK ? null : { month, dark: month - wentDark }
}

/**
 * OCHA's list dates from 2020. These places no longer carry the fallen regime's names:
 * «السلام» by the minister of local administration, August 2026 (sana.sy/locals/2559594);
 * «ضاحية الشام» as the governorate calls it (hlp.syria-report.com); «قرى الشام»
 * (ar.wikipedia.org); «عدرا العمالية» is the workers' town's own name.
 */
const RENAMED = { C2340: 'عدرا العمالية', C2341: 'ضاحية الشام', C2439: 'قرى الشام', C6275: 'السلام' }

/** The page's data from committed inputs only: deterministic, so the test can compare it. */
export function buildTowns() {
  const round = currentRound()
  const survey = readJson(join(ATLAS, 'dtm', round, 'provenance.json'))
  const rows = parseCsv(readText(join(ATLAS, 'dtm', round, 'locations.csv')))
  const places = new Map(parseCsv(readText(join(ATLAS, 'place-names', 'names.csv'))).map((row) => [row.pcode, row]))
  const subdistricts = parseCsv(readText(join(ATLAS, 'cod-ab', 'admin3.csv')))
  const governorates = readJson(join(DATA, 'governorates.json'))
  const districts = [{ id: 'damascus', governorate: 'damascus', name_ar: 'دمشق' }, ...readJson(join(ATLAS, 'districts.json')).districts]
  const areas = new Set([...subdistricts, ...districts, ...governorates].map((area) => foldName(area.name_ar)))

  const nights = readJson(join(DATA, 'atlas-nights.json'))
  const { grid, lut, months } = nights
  const threshold = readJson(join(DATA, 'atlas-nights-settings.json')).lit_threshold
  const { minLon, maxLat, kx, scale } = readJson(join(DATA, 'atlas-map.json')).projection
  const codes = unzlibSync(readFileSync(join(ROOT, 'public', grid.packed_asset)))
  const cells = grid.cols * grid.rows
  const since = months.findIndex((month) => month.ym === SINCE)

  const colOf = (lon) => Math.floor((lon - grid.west) / grid.cell_lon)
  const rowOf = (lat) => Math.floor((grid.north - lat) / grid.cell_lat)
  /** A position in tenths, rounded to the side that keeps the town in its own cell: the page reads its light from there. */
  const inTenths = (value, staysInCell) => [Math.round, Math.floor, Math.ceil].map((round) => round(value * 10)).find((tenths) => staysInCell(tenths / 10))

  const lightAt = (lon, lat) => {
    const col = colOf(lon)
    const row = rowOf(lat)
    if (col < 0 || col >= grid.cols || row < 0 || row >= grid.rows) return null
    const monthly = months.map((_, i) => codes[i * cells + row * grid.cols + col]).map((code) => (code === lut.nodata ? null : lut.values[code]))
    const light = relight(monthly, threshold)

    return light && light.month >= since ? light : null
  }

  // IOM counts the big cities by neighbourhood: a town is its community's rows together.
  const byTown = new Map()
  for (const row of rows) byTown.set(row.admin4_pcode, [...(byTown.get(row.admin4_pcode) ?? []), row])

  const towns = [...byTown].sort(([a], [b]) => (a < b ? -1 : 1)).map(([code, parts]) => {
    const place = places.get(code)
    // OCHA's position first: IOM gives none for some cities, and two villages with longitude and latitude swapped.
    const [lon, lat] = [Number((place ?? parts[0]).lon), Number((place ?? parts[0]).lat)]
    const total = (key) => parts.reduce((sum, part) => sum + Number(part[key]), 0)
    const light = lightAt(lon, lat)

    return [
      code,
      RENAMED[code] ?? (place ? placeName(place.name_ar, areas) : parts[0].name_en),
      subdistricts.findIndex((area) => area.pcode === parts[0].admin3_pcode),
      districts.findIndex((district) => district.id === parts[0].district_id),
      inTenths((lon - minLon) * kx * scale, (x) => colOf(x / (kx * scale) + minLon) === colOf(lon)),
      inTenths((maxLat - lat) * scale, (y) => rowOf(maxLat - y / scale) === rowOf(lat)),
      total('idp_returnees'),
      total('arrivals_origin'),
      total('total_population'),
      total('idp_returnees_year') + total('arrivals_origin_year'),
      total('idps'),
      ...(light ? [light.month - since, light.dark] : []),
    ]
  })

  const top = {}
  for (const town of towns) {
    const [code, name, , district] = town
    const count = town[6] + town[7]
    if (count === 0) continue
    const { id, governorate } = districts[district]
    for (const unit of [`gov:${governorate}`, `dist:${id}`]) {
      top[unit] = [...(top[unit] ?? []), [code, name, count]].sort((a, b) => b[2] - a[2]).slice(0, TOP)
    }
  }

  const shown = months.flatMap((month, i) => (month.month === MONTH ? [i] : []))
  const packed = zlibSync(Buffer.concat(shown.map((i) => codes.subarray(i * cells, (i + 1) * cells))), { level: 9 })
  const asset = `octobers-${createHash('sha256').update(packed).digest('hex').slice(0, 12)}.bin`

  const comment = `Generated by scripts/atlas/build-towns.mjs from IOM DTM ${round} (CC BY), OCHA populated places (CC BY-IGO) and NASA Black Marble VNP46A3. Do not edit by hand.`

  return {
    page: {
      comment,
      reference_period: survey.reference_period,
      since: SINCE,
      year: survey.year_to_date,
      returned: towns.reduce((sum, town) => sum + town[6] + town[7], 0),
      relit: towns.filter((town) => town.length > 11 && town[8] > 0).length,
      km_per_unit: Number((KM_PER_DEGREE / scale).toFixed(5)),
      lights: {
        nodata: lut.nodata,
        radiance: lut.values,
        display: nights.display,
        asset: `/assets/atlas/nights/${asset}`,
        grid: { cols: grid.cols, rows: grid.rows, west: grid.west, north: grid.north, cell_lon: grid.cell_lon, cell_lat: grid.cell_lat },
        nights: shown.map((i) => ({ ym: months[i].ym, mean: months[i].mean_radiance })),
      },
    },
    towns: {
      comment,
      subdistricts: subdistricts.map((area) => area.name_ar),
      districts: districts.map(({ id, governorate, name_ar }) => [id, governorate, name_ar]),
      towns,
    },
    top: { comment, reference_period: survey.reference_period, since: SINCE, units: top },
    packed,
  }
}

export const serialise = (value) => `${JSON.stringify(value)}\n`

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { page, towns, top, packed } = buildTowns()
  writeFileSync(join(ROOT, 'public', page.lights.asset), packed)
  writeFileSync(PATHS.page, serialise(page))
  writeFileSync(PATHS.towns, serialise(towns))
  writeFileSync(PATHS.top, serialise(top))
  const old = readdirSync(NIGHTS).filter((name) => /^octobers-.*\.bin$/.test(name) && !page.lights.asset.endsWith(name))
  for (const name of old) rmSync(join(NIGHTS, name))
  console.log(`${towns.towns.length} towns, ${page.returned} returned, light back in ${page.relit}, nights ${packed.length} bytes`)
}
