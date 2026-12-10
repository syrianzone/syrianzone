// Tells which atlas sources have a newer release than the committed snapshot.
//
//   node scripts/atlas/check-freshness.mjs
//
// Prints one line per source and exits 1 when any is stale, so a person runs
// that source's fetcher (docs/runbooks/atlas-data-refresh.md). It needs the
// network, so it never belongs in the gate. The official administrative
// divisions have their own check: scripts/atlas/check-admin-divisions.mjs.

import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { lastCompleteMonth, CLIMATE_DIR } from './fetch-climate.mjs'
import { DATASET as DTM_DATASET, DTM_DIR } from './fetch-dtm.mjs'
import { DATASET as RAINFALL_DATASET, RAINFALL_DIR, RESOURCE_NAME } from './fetch-rainfall.mjs'
import { newestRound } from './lib/dtm.mjs'
import { packageShow } from './lib/hdx.mjs'

/** The newest snapshot folder of a source (folder names sort by date or round), with its provenance. */
export function newestSnapshot(dir, sortKey = (name) => name) {
  if (!existsSync(dir)) return null
  const names = readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(dir, entry.name, 'provenance.json')))
    .map((entry) => entry.name)
    .sort((a, b) => (sortKey(a) < sortKey(b) ? -1 : sortKey(a) > sortKey(b) ? 1 : 0))
  const name = names.at(-1)

  return name ? { name, provenance: JSON.parse(readFileSync(join(dir, name, 'provenance.json'), 'utf8')) } : null
}

const roundNumber = (name) => String(Number(name.replace('round-', ''))).padStart(6, '0')

async function main() {
  const lines = []

  const dtm = newestSnapshot(DTM_DIR, roundNumber)
  const dtmRemote = newestRound((await packageShow(DTM_DATASET)).resources)
  lines.push({
    source: 'dtm',
    stale: !dtm || dtmRemote.round > dtm.provenance.round,
    text: `snapshot round ${dtm?.provenance.round ?? 'none'}, HDX has round ${dtmRemote.round} (${dtmRemote.period}) → node scripts/atlas/fetch-dtm.mjs`,
  })

  const rainfall = newestSnapshot(RAINFALL_DIR)
  const resource = (await packageShow(RAINFALL_DATASET)).resources.find((item) => item.name === RESOURCE_NAME)
  lines.push({
    source: 'rainfall',
    stale: !rainfall || !resource || resource.last_modified > rainfall.provenance.resource_last_modified,
    text: `snapshot to the dekad of ${rainfall?.name ?? 'none'} (file of ${rainfall?.provenance.resource_last_modified?.slice(0, 10) ?? '—'}), HDX file of ${resource?.last_modified?.slice(0, 10) ?? 'missing'} → node scripts/atlas/fetch-rainfall.mjs`,
  })

  const climate = newestSnapshot(CLIMATE_DIR)
  const month = lastCompleteMonth()
  lines.push({
    source: 'climate',
    stale: !climate || climate.name < month,
    text: `snapshot to ${climate?.name ?? 'none'}, ERA5 has ${month} → node scripts/atlas/fetch-climate.mjs`,
  })

  for (const line of lines) console.log(`${line.stale ? 'STALE' : 'ok   '} ${line.source.padEnd(9)} ${line.text}`)
  console.log('Admin divisions: node scripts/atlas/check-admin-divisions.mjs')
  if (lines.some((line) => line.stale)) process.exitCode = 1
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message)
    process.exit(2)
  })
}
