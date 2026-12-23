// Turns Ookla's speed-test tiles into the figures and dots of /atlas/telecom.
//
//   node scripts/atlas/build-telecom.mjs                      the page's data, from the committed snapshot
//   node scripts/atlas/build-telecom.mjs --snapshot 2025-q4   first cut that quarter's download to Syria
//
// `--snapshot` needs `scripts/atlas/fetch-ookla.py`, whose download is
// gitignored. The second step reads committed files only, so
// `build-telecom.test.ts` can check that the page's data is fresh.
//
// Writes:
//   storage/app/seed_data/atlas/telecom/ookla/<quarter>/{mobile,fixed}.csv   tiles inside Syria (--snapshot)
//   resources/data/atlas-telecom.json        units, values, class breaks (in the SSR HTML)
//   resources/data/atlas-telecom-dots.json   the map's dots (a lazy chunk)

import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { equirectangular } from '../lib/geo.mjs'
import { FRAME, WIDTH } from '../lib/syria-drawing.mjs'
import { polygonIndex } from './lib/geometry.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const ATLAS = join(ROOT, 'storage', 'app', 'seed_data', 'atlas')
const SNAPSHOTS = join(ATLAS, 'telecom', 'ookla')
export const PATHS = {
  values: join(ROOT, 'resources', 'data', 'atlas-telecom.json'),
  dots: join(ROOT, 'resources', 'data', 'atlas-telecom-dots.json'),
  occupied: join(ATLAS, 'telecom', 'occupied-golan.geojson'),
  districts: join(ATLAS, 'districts.geojson'),
  crosswalk: join(ATLAS, 'districts.json'),
  governorates: join(ROOT, 'resources', 'data', 'governorates.json'),
}

export const NETWORKS = ['mobile', 'fixed']
/** A unit with fewer tests than this has no figure: a handful of phones is not a district. */
export const MIN_TESTS = 30
/** Dots are quadkey cells of this zoom (about 2 km), each at the centre of its tests. */
const DOT_ZOOM = 14
/** Dot size classes, by the tests in a cell. */
export const DOT_TESTS = [3, 15, 75, 400]
/** Lower edges of the colour classes: one table for the map, the legend, the list and the dots. */
export const BREAKS = {
  mobile_download: [10, 20, 30, 50],
  fixed_download: [5, 10, 20, 40],
  mobile_latency: [40, 60, 80, 120],
  fixed_latency: [40, 60, 80, 120],
}

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))
const COLUMNS = ['quadkey', 'tile_x', 'tile_y', 'avg_d_kbps', 'avg_u_kbps', 'avg_lat_ms', 'tests', 'devices']

function readTiles(path) {
  const [header, ...lines] = readFileSync(path, 'utf8').trim().split('\n').map((line) => line.trim())
  if (header !== COLUMNS.join(',')) throw new Error(`${path}: unexpected header ${header}`)

  return lines.map((line) => {
    const [quadkey, lon, lat, d, u, latency, tests, devices] = line.split(',')

    return { quadkey, point: [Number(lon), Number(lat)], download: Number(d) / 1000, upload: Number(u) / 1000, latency: Number(latency), tests: Number(tests), devices: Number(devices) }
  })
}

/** The quarter the page shows: the newest committed snapshot. */
export function currentQuarter() {
  return readdirSync(SNAPSHOTS).filter((name) => /^\d{4}-q[1-4]$/.test(name)).sort().at(-1)
}

/** The value half of the tests fall at or below: each tile's average, weighted by its tests. */
export function weightedMedian(tiles, key) {
  const sorted = [...tiles].sort((a, b) => a[key] - b[key])
  const half = sorted.reduce((sum, tile) => sum + tile.tests, 0) / 2
  let seen = 0
  for (const tile of sorted) {
    seen += tile.tests
    if (seen >= half) return tile[key]
  }

  return null
}

const sum = (tiles, key) => tiles.reduce((total, tile) => total + tile[key], 0)
const tenth = (value) => Math.round(value * 10) / 10
const summarise = (tiles) => ({
  download: tenth(weightedMedian(tiles, 'download')),
  upload: tenth(weightedMedian(tiles, 'upload')),
  latency: Math.round(weightedMedian(tiles, 'latency')),
  tests: sum(tiles, 'tests'),
})
const group = (items, keyOf) => {
  const groups = new Map()
  for (const item of items) {
    const key = keyOf(item)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(item)
  }

  return groups
}
const classOf = (value, breaks) => breaks.filter((edge) => value >= edge).length

/** The page's data from committed inputs only: deterministic, so the test can compare it. */
export function buildTelecom() {
  const quarter = currentQuarter()
  const governorates = readJson(PATHS.governorates)
  const crosswalk = readJson(PATHS.crosswalk)
  const districtFeatures = readJson(PATHS.districts).features
  const districtsAt = polygonIndex(districtFeatures)
  const occupiedAt = polygonIndex(readJson(PATHS.occupied).features)
  const { project } = equirectangular(FRAME, WIDTH)

  const districts = [{ id: 'damascus', governorate: 'damascus', name_ar: governorates.find((g) => g.id === 'damascus').name_ar }, ...crosswalk.districts]
  const units = governorates.flatMap((g) => [
    { id: `gov:${g.id}`, level: 'governorate', governorate_id: g.id, name_ar: g.name_ar },
    ...districts.filter((d) => d.governorate === g.id).map((d) => ({ id: `dist:${d.id}`, level: 'district', governorate_id: g.id, name_ar: d.name_ar })),
  ])

  const national = {}
  const values = {}
  const dots = {}
  for (const network of NETWORKS) {
    const inside = readTiles(join(SNAPSHOTS, quarter, `${network}.csv`))
    // Tests west of the 1974 line run on Israeli networks: they say nothing about Syria's.
    const tiles = inside.filter((tile) => occupiedAt.lookup(tile.point).length === 0)
    for (const tile of tiles) {
      const [feature] = districtsAt.lookup(tile.point)
      if (feature === undefined) throw new Error(`${network} tile ${tile.quadkey} is outside the districts`)
      tile.district = feature.properties
    }

    national[network] = { ...summarise(tiles), devices: sum(tiles, 'devices'), excluded_tests: sum(inside, 'tests') - sum(tiles, 'tests') }
    const byUnit = new Map([
      ...[...group(tiles, (tile) => tile.district.governorate)].map(([id, list]) => [`gov:${id}`, list]),
      ...[...group(tiles, (tile) => tile.district.id)].map(([id, list]) => [`dist:${id}`, list]),
    ])
    for (const key of ['download', 'upload', 'latency', 'tests']) values[`${network}_${key}`] = {}
    for (const unit of units) {
      const list = byUnit.get(unit.id) ?? []
      const tests = sum(list, 'tests')
      values[`${network}_tests`][unit.id] = tests
      if (tests < MIN_TESTS) continue
      const figures = summarise(list)
      for (const key of ['download', 'upload', 'latency']) values[`${network}_${key}`][unit.id] = figures[key]
    }

    // Each dot is [x, y, code]: x and y in tenths of a drawing unit, code = size · 25 + download class · 5 + latency class.
    dots[network] = [...group(tiles, (tile) => tile.quadkey.slice(0, DOT_ZOOM))]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .flatMap(([, list]) => {
        const tests = sum(list, 'tests')
        const centre = [0, 1].map((axis) => list.reduce((total, tile) => total + tile.point[axis] * tile.tests, 0) / tests)
        const [x, y] = project(centre)
        const code =
          classOf(tests, DOT_TESTS) * 25 +
          classOf(weightedMedian(list, 'download'), BREAKS[`${network}_download`]) * 5 +
          classOf(weightedMedian(list, 'latency'), BREAKS[`${network}_latency`])

        return [Math.round(x * 10), Math.round(y * 10), code]
      })
  }

  const comment = `Generated by scripts/atlas/build-telecom.mjs from storage/app/seed_data/atlas/telecom/ookla/${quarter}. Speedtest by Ookla Global Fixed and Mobile Network Performance Maps, CC BY-NC-SA 4.0. Do not edit by hand.`

  return {
    values: { comment, quarter, min_tests: MIN_TESTS, breaks: BREAKS, national, units, values },
    dots: { comment, ...dots },
  }
}

export const serialise = (value) => `${JSON.stringify(value)}\n`

/**
 * Cuts a downloaded quarter to the tiles inside Syria's districts. Nothing is
 * written until both networks pass: `currentQuarter()` picks the newest folder,
 * so a rejected quarter must not leave one behind.
 */
export function snapshot(quarter, { sources = join(ATLAS, 'sources', 'ookla'), snapshots = SNAPSHOTS } = {}) {
  const districtsAt = polygonIndex(readJson(PATHS.districts).features)
  const files = NETWORKS.map((network) => {
    const [header, ...lines] = readFileSync(join(sources, quarter, `${network}.csv`), 'utf8').trim().split('\n').map((line) => line.trim())
    const kept = lines
      .map((line) => {
        const [quadkey, lon, lat, ...rest] = line.split(',')

        return [quadkey, Number(lon).toFixed(4), Number(lat).toFixed(4), ...rest]
      })
      // Tested as stored: rounding (about 5 m) can move a border tile out of every district.
      .filter(([, lon, lat]) => districtsAt.lookup([Number(lon), Number(lat)]).length > 0)
      .map((fields) => fields.join(','))
      .sort()
    // A quarter this thin is a gap in the source, not a picture of the country (2026 Q1–Q3 hold under 100 mobile tiles).
    if (kept.length < 1000) throw new Error(`${quarter} ${network}: only ${kept.length} tiles in Syria; keep the older snapshot`)

    return { network, kept, text: `${[header, ...kept].join('\n')}\n` }
  })

  mkdirSync(join(snapshots, quarter), { recursive: true })
  for (const { network, kept, text } of files) {
    writeFileSync(join(snapshots, quarter, `${network}.csv`), text)
    console.log(`${quarter} ${network}: ${kept.length} tiles in Syria`)
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const at = process.argv.indexOf('--snapshot')
  if (at !== -1) snapshot(process.argv[at + 1])
  const { values, dots } = buildTelecom()
  writeFileSync(PATHS.values, serialise(values))
  writeFileSync(PATHS.dots, serialise(dots))
  console.log(`wrote ${PATHS.values} and ${PATHS.dots}`, values.national)
}
