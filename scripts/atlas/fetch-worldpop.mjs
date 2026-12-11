// Sums WorldPop's modelled population over each official district and
// governorate: an independent check on IOM DTM's key-informant estimates.
//
//   node scripts/atlas/fetch-worldpop.mjs [year]     (default: this year)
//
// Writes, for the year Y:
//   storage/app/seed_data/atlas/sources/worldpop/syr_pop_Y_CN_100m_R2025A_v1.tif   the download (gitignored cache)
//   storage/app/seed_data/atlas/worldpop/Y/units.csv          the modelled population per unit (committed)
//   storage/app/seed_data/atlas/worldpop/Y/provenance.json    the dataset row (committed)
//
// The grid is WorldPop Global2 R2025A, constrained, 100 m (3 arc-seconds):
// people per cell, modelled from census-based totals, building footprints and
// covariates, for 2015–2030. Each populated cell goes to the district its
// centre falls in (or, on a simplified edge, the nearest within 2 km: the
// shared rule of lib/assign-district.mjs); a governorate is the sum of its
// districts. `php artisan atlas:import worldpop` loads it.
//
// It fails when the grid is not the expected one, when more than 1,000 people
// fall outside every district, or when the districts do not add up to the grid.
// Dataset: https://hub.worldpop.org/geodata/listing?id=135, DOI 10.5258/SOTON/WP00839 (CC BY 4.0).

import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fromFile } from 'geotiff'
import { districtAssigner } from './lib/assign-district.mjs'
import { polygonIndex } from './lib/geometry.mjs'
import { today, writeJson } from './lib/hdx.mjs'
import { csvLine } from './lib/text.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const ATLAS = join(ROOT, 'storage', 'app', 'seed_data', 'atlas')
export const WORLDPOP_DIR = join(ATLAS, 'worldpop')
const CACHE_DIR = join(ATLAS, 'sources', 'worldpop')

export const RELEASE = 'R2025A'
export const LANDING_URL = 'https://hub.worldpop.org/geodata/listing?id=135'
export const DOI_URL = 'https://doi.org/10.5258/SOTON/WP00839'
const API = 'https://hub.worldpop.org/rest/data/pop/G2_CN_POP_R25A_100m?iso3=SYR'

/** Population left unplaced (cells beyond every district's 2 km margin) above this fails the run. */
const MAX_UNPLACED = 1000

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))

/** WorldPop's record for one year of the Syria grid. */
async function record(year) {
  const response = await fetch(API)
  if (!response.ok) throw new Error(`GET ${API} → HTTP ${response.status}`)
  const found = (await response.json()).data.find((item) => String(item.popyear) === String(year))
  if (!found) throw new Error(`WorldPop ${RELEASE} has no Syria grid for ${year}`)

  return found
}

async function download(url) {
  const path = join(CACHE_DIR, url.split('/').pop())
  if (!existsSync(path)) {
    const response = await fetch(url)
    if (!response.ok) throw new Error(`GET ${url} → HTTP ${response.status}`)
    mkdirSync(CACHE_DIR, { recursive: true })
    writeFileSync(path, new Uint8Array(await response.arrayBuffer()))
  }

  return { path, sha256: createHash('sha256').update(readFileSync(path)).digest('hex') }
}

/**
 * The population of each district in a grid file: `{ districts: Map<id, people>, total, unplaced, cells }`.
 * Read tile by tile, so the 48 million cells never sit in memory at once.
 */
export async function sumByDistrict(path, districtsGeojson) {
  const image = await (await fromFile(path)).getImage()
  const [originLon, originLat] = image.getOrigin()
  const [stepX, stepY] = image.getResolution()
  if (Math.abs(stepX - 1 / 1200) > 1e-9 || Math.abs(stepY + 1 / 1200) > 1e-9) throw new Error(`Cells of ${stepX}° × ${stepY}°, expected 3″`)
  const noData = image.getGDALNoData()
  const width = image.getWidth()
  const height = image.getHeight()
  const tile = image.getTileWidth() || 512

  const features = districtsGeojson.features
  const index = polygonIndex(features)
  const assigner = districtAssigner(districtsGeojson)
  const districts = new Map(features.map((feature) => [feature.properties.id, 0]))
  let total = 0
  let unplaced = 0
  let cells = 0

  for (let y0 = 0; y0 < height; y0 += tile) {
    for (let x0 = 0; x0 < width; x0 += tile) {
      const window = [x0, y0, Math.min(x0 + tile, width), Math.min(y0 + tile, height)]
      const [values] = await image.readRasters({ window })
      const w = window[2] - x0
      for (let i = 0; i < values.length; i++) {
        const value = values[i]
        if (!(value > 0) || value === noData) continue
        cells++
        total += value
        const point = [originLon + (x0 + (i % w) + 0.5) * stepX, originLat + (y0 + Math.floor(i / w) + 0.5) * stepY]
        const hits = index.lookup(point)
        const id = hits.length === 1 ? hits[0].properties.id : assigner.assign(point).id
        if (id) districts.set(id, districts.get(id) + value)
        else unplaced += value
      }
    }
  }

  return { districts, total, unplaced, cells }
}

async function main() {
  const year = Number(process.argv[2] ?? new Date().getUTCFullYear())
  const meta = await record(year)
  const url = meta.files.find((file) => file.endsWith('.tif'))
  const { path, sha256 } = await download(url)

  const geojson = readJson(join(ATLAS, 'districts.geojson'))
  const governorateOf = new Map(geojson.features.map((feature) => [feature.properties.id, feature.properties.governorate]))
  const { districts, total, unplaced, cells } = await sumByDistrict(path, geojson)
  if (unplaced > MAX_UNPLACED) throw new Error(`${Math.round(unplaced)} people fall outside every district`)

  const units = new Map()
  for (const [id, people] of districts) {
    const governorate = governorateOf.get(id)
    units.set(`dist:${id}`, people)
    units.set(`gov:${governorate}`, (units.get(`gov:${governorate}`) ?? 0) + people)
  }
  const placed = [...units].filter(([id]) => id.startsWith('gov:')).reduce((sum, [, people]) => sum + people, 0)
  if (Math.abs(placed + unplaced - total) > 1) throw new Error(`The districts add up to ${placed}, the grid to ${total}`)

  const out = join(WORLDPOP_DIR, String(year))
  mkdirSync(out, { recursive: true })
  const rows = [...units].sort(([a], [b]) => a.localeCompare(b, 'en')).map(([id, people]) => csvLine([id, Math.round(people)]))
  writeFileSync(join(out, 'units.csv'), `${[csvLine(['unit_id', 'population']), ...rows].join('\n')}\n`)
  writeJson(join(out, 'provenance.json'), {
    comment: 'Generated by scripts/atlas/fetch-worldpop.mjs. Do not edit by hand.',
    source: 'worldpop',
    version: String(year),
    release: RELEASE,
    reference_period: String(year),
    title: meta.title,
    publisher: 'WorldPop, University of Southampton',
    doi: meta.doi,
    landing_url: LANDING_URL,
    download_url: url,
    file: url.split('/').pop(),
    licence: 'CC BY 4.0',
    published_at: meta.date ?? null,
    retrieved_at: today(),
    sha256,
    cells,
    grid_total: Math.round(total),
    unplaced: Math.round(unplaced),
  })

  console.log(`${year}: ${cells.toLocaleString('en')} populated cells, ${Math.round(total).toLocaleString('en')} people, ${Math.round(unplaced)} outside every district`)
  console.log(`Wrote ${rows.length} units to ${out}`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message)
    process.exit(1)
  })
}
