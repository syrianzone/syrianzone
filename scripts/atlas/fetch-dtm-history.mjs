// Snapshots IOM DTM Syria's earlier Baseline Assessment rounds, per unit, for
// the atlas's history charts.
//
//   node scripts/atlas/fetch-dtm-history.mjs
//
// For every round on HDX from round 2 up to the one before the newest
// committed `dtm/round-N` snapshot, writes:
//   storage/app/seed_data/atlas/sources/dtm/<file>.xlsx                 the download (gitignored cache)
//   storage/app/seed_data/atlas/dtm-history/round-N/units.csv           five groups and the total per governorate and district (committed)
//   storage/app/seed_data/atlas/dtm-history/round-N/provenance.json     the dataset row (committed)
//
// Only per-unit sums are committed (≈ 85 rows a round), not every location:
// the history shows how a unit's figures moved, and the current round keeps
// its full `locations.csv`. Each location is placed in the district the newest
// round placed the same location code in, else by its coordinates or its
// sub-district (lib/dtm.mjs). `php artisan atlas:import dtm-history` loads
// them as earlier releases of the DTM dataset, never as the current one.
//
// Earlier workbooks vary in layout; lib/dtm-history.mjs reads them and says
// why round 1 is left out. Dataset:
// https://data.humdata.org/dataset/syrian-arab-republic-displacement-data-iom-dtm (CC BY).

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { newestSnapshot } from './check-freshness.mjs'
import { DATASET, DTM_DIR } from './fetch-dtm.mjs'
import { districtAssigner } from './lib/assign-district.mjs'
import { FIRST_ROUND, UNITS_COLUMNS, aggregateRound, historyRow, mapHistoryHeader, pickSheet, placeHistorical } from './lib/dtm-history.mjs'
import { locateDistrict, parseRoundName } from './lib/dtm.mjs'
import { dateOf, downloadResource, landingUrl, packageShow, today, writeJson } from './lib/hdx.mjs'
import { csvLine, parseCsv } from './lib/text.mjs'
import { readSheetObjects, sheetNames } from './lib/xlsx.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const ATLAS = join(ROOT, 'storage', 'app', 'seed_data', 'atlas')
export const HISTORY_DIR = join(ATLAS, 'dtm-history')
const CACHE_DIR = join(ATLAS, 'sources', 'dtm')

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'))

/** Reads, places and sums one earlier round's workbook. */
export function readHistoricalRound(bytes, { known, assigner, governorateOf, crosswalk }) {
  const sheet = pickSheet(sheetNames(bytes))
  const { header, rows: raw } = readSheetObjects(bytes, sheet)
  const map = mapHistoryHeader(header)
  const errors = []
  const seen = new Set()
  const duplicates = []
  const rows = []
  for (const source of raw) {
    // The HXL hashtag row some rounds carry under the header.
    if (Object.values(source).some((cell) => typeof cell === 'string' && /^#[a-z]/.test(cell))) continue
    const { row, error } = historyRow(source, map)
    if (error) {
      errors.push(error)
      continue
    }
    // A location listed twice (round 9 has one assessed on two dates) counts once: the first row.
    if (seen.has(row.location_pcode)) {
      duplicates.push(row.location_pcode)
      continue
    }
    seen.add(row.location_pcode)
    rows.push(row)
  }
  if (errors.length) throw new Error(`${errors.length} rows could not be read:\n  ${errors.slice(0, 20).join('\n  ')}`)

  const locate = {
    governorateOf,
    place: (row) => locateDistrict(row, { assigner, governorateOf, crosswalk }),
  }
  const matches = {}
  const result = aggregateRound(rows, {
    governorateOf,
    place: (row) => {
      const placed = placeHistorical(row, { known, locate })
      matches[placed.match ?? 'unplaced'] = (matches[placed.match ?? 'unplaced'] ?? 0) + 1

      return placed
    },
  })

  return { ...result, sheet, locations: rows.length, duplicates, matches, hasCoordinates: Boolean(map.lon && map.lat) }
}

async function main() {
  const newest = newestSnapshot(DTM_DIR, (name) => String(Number(name.replace('round-', ''))).padStart(6, '0'))
  if (!newest) throw new Error('No dtm/round-N snapshot: run fetch-dtm.mjs first')
  const known = new Map(parseCsv(readFileSync(join(DTM_DIR, newest.name, 'locations.csv'), 'utf8')).map((row) => [row.location_pcode, row.district_id]))

  const governorates = readJson(join(ROOT, 'resources', 'data', 'governorates.json'))
  const context = {
    known,
    assigner: districtAssigner(readJson(join(ATLAS, 'districts.geojson'))),
    governorateOf: Object.fromEntries(governorates.map((g) => [g.pcode, g.id])),
    crosswalk: readJson(join(ATLAS, 'districts.json')),
  }

  const meta = await packageShow(DATASET)
  const rounds = meta.resources
    .map((resource) => ({ resource, ...parseRoundName(resource.name) }))
    .filter((item) => item.round >= FIRST_ROUND && item.round < newest.provenance.round)
    .sort((a, b) => a.round - b.round)

  for (const { resource, round, period } of rounds) {
    const download = await downloadResource(resource, CACHE_DIR)
    const result = readHistoricalRound(download.bytes, context)
    const units = [...result.units.entries()].sort(([a], [b]) => a.localeCompare(b, 'en'))

    const out = join(HISTORY_DIR, `round-${round}`)
    mkdirSync(out, { recursive: true })
    writeFileSync(join(out, 'units.csv'), `${[csvLine(UNITS_COLUMNS), ...units.map(([id, sums]) => csvLine([id, ...UNITS_COLUMNS.slice(1).map((c) => sums[c])]))].join('\n')}\n`)
    writeJson(join(out, 'provenance.json'), {
      comment: 'Generated by scripts/atlas/fetch-dtm-history.mjs. Do not edit by hand.',
      source: 'dtm-baseline',
      version: `round-${round}`,
      round,
      reference_period: period,
      title: resource.name,
      publisher: meta.organization?.title ?? null,
      landing_url: landingUrl(DATASET),
      download_url: resource.url,
      resource_id: resource.id,
      file: download.name,
      licence: meta.license_title,
      published_at: dateOf(resource.created ?? resource.last_modified),
      resource_last_modified: resource.last_modified,
      retrieved_at: today(),
      sha256: download.sha256,
      sheet: result.sheet,
      locations: result.locations,
      coordinates: result.hasCoordinates,
      district_match: result.matches,
      unplaced: result.unplaced,
      duplicates_dropped: result.duplicates,
      rows_not_adding_up: result.mismatches,
      totals: result.national,
    })

    console.log(
      `Round ${String(round).padStart(2)} (${period}): ${result.locations} locations, total ${result.national.total_population.toLocaleString('en')}` +
        `${result.unplaced ? `, ${result.unplaced} not placed in a district` : ''}${result.mismatches ? `, ${result.mismatches} rows not adding up` : ''}${result.duplicates.length ? `, ${result.duplicates.length} duplicate rows dropped` : ''}`,
    )
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message)
    process.exit(1)
  })
}
