// Tells whether the official administrative-divisions report has changed since
// the committed snapshot.
//
//   node scripts/atlas/check-admin-divisions.mjs
//
// Opens the report (no data queries) and compares its title and
// LastRefreshTime with `admin-divisions/<date>/report.json`. Exits 1 when
// either differs, so a person re-runs fetch-admin-divisions.mjs and reviews
// districts.json. Run it by hand before a data refresh; it needs the network,
// so it never belongs in the gate.

import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { REPORT_URL, SNAPSHOT_DIR } from './fetch-admin-divisions.mjs'
import { openReport } from './lib/powerbi.mjs'

async function main() {
  const snapshot = JSON.parse(readFileSync(join(SNAPSHOT_DIR, 'report.json'), 'utf8'))
  const report = await openReport(REPORT_URL)
  const changes = [
    ['title', snapshot.title, report.title],
    ['LastRefreshTime', snapshot.last_refresh_time, report.lastRefreshTime],
  ].filter(([, was, now]) => was !== now)

  if (changes.length === 0) {
    console.log(`Unchanged: "${report.title}", refreshed ${report.lastRefreshTime}.`)

    return
  }
  for (const [field, was, now] of changes) console.log(`${field} changed: ${was} → ${now}`)
  console.log('Re-run scripts/atlas/fetch-admin-divisions.mjs and review districts.json.')
  process.exitCode = 1
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message)
    process.exit(2)
  })
}
