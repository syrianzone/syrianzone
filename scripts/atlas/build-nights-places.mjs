import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { polygonIndex } from './lib/geometry.mjs'

const read = (file) => JSON.parse(readFileSync(new URL('../../' + file, import.meta.url), 'utf8'))
const output = new URL('../../resources/data/atlas-nights-places.json', import.meta.url)

export function indexNightsPlaces(grid, slugs, border, districts) {
  const withinSyria = polygonIndex(border)
  const withinDistrict = polygonIndex(districts)
  const runs = []
  const problems = []

  for (let row = 0; row < grid.rows; row++) {
    let run
    for (let col = 0; col < grid.cols; col++) {
      const centre = [grid.west + (col + 0.5) * grid.cell_lon, grid.north - (row + 0.5) * grid.cell_lat]
      if (!withinSyria.lookup(centre).length) {
        run = undefined
        continue
      }
      const hits = [...new Set(withinDistrict.lookup(centre).map(({ properties }) => properties.governorate))]
      const index = slugs.indexOf(hits[0])
      if (hits.length !== 1 || index < 0) {
        problems.push(`${centre.join(', ')}: ${hits.join(', ') || 'no governorate'}`)
        run = undefined
        continue
      }
      if (run?.[2] === index) run[1]++
      else {
        run = [row * grid.cols + col, 1, index]
        runs.push(run)
      }
    }
  }

  if (problems.length) throw new Error(`Invalid governorate assignments:\n${problems.join('\n')}`)
  return runs
}

export function nightsPlaces() {
  const { grid } = read('resources/data/atlas-nights.json')
  const map = read('resources/data/atlas-map.json')
  const { rows, cols, west, east, south, north, cell_lon, cell_lat, frame_width, frame_height } = grid
  const { minLon, maxLat, kx, scale } = map.projection
  if (map.width !== frame_width || map.height !== frame_height || west !== minLon || north !== maxLat ||
      rows * cols !== grid.bytes_per_month ||
      Math.abs((east - west) - cols * cell_lon) > 1e-6 ||
      Math.abs((north - south) - rows * cell_lat) > 1e-6 ||
      Math.abs(cols * cell_lon * kx * scale - frame_width) > 0.01 ||
      Math.abs(rows * cell_lat * scale - frame_height) > 0.01) {
    throw new Error('Night lights grid does not match the Atlas frame.')
  }
  const slugs = read('resources/data/governorates.json').map(({ id }) => id).sort()
  const border = read('public/assets/population/syria_border.geojson').features
  const districts = read('storage/app/seed_data/atlas/districts.geojson').features
  const signature = [rows, cols, west, east, south, north, cell_lon, cell_lat, frame_width, frame_height]
  const runs = indexNightsPlaces(grid, slugs, border, districts)
  if (new Set(runs.map((run) => run[2])).size !== slugs.length) throw new Error('A governorate has no grid cells.')
  return { version: 1, signature, slugs, runs }
}

export function serializeNightsPlaces(lookup) {
  return JSON.stringify(lookup) + '\n'
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  writeFileSync(output, serializeNightsPlaces(nightsPlaces()))
}
