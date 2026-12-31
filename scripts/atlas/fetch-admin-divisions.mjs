// Snapshots the official administrative-divisions report (Power BI, 30 July 2025).
//
//   node scripts/atlas/fetch-admin-divisions.mjs            -> writes the snapshot
//   node scripts/atlas/fetch-admin-divisions.mjs --maps     -> also downloads the report's TopoJSON maps
//
// The report is the official list of governorates, districts (مناطق),
// sub-districts (نواحي) and localities (تجمعات). It has no export, so this
// script reads it through the public viewer's own endpoints
// (`lib/powerbi.mjs`) and writes a dated raw snapshot under
// `storage/app/seed_data/atlas/admin-divisions/<date>/`:
//
//   report.json      title, model, LastRefreshTime, sections, national counts,
//                    and each table's row count (committed)
//   localities.csv   one row per locality, all tables, normalised whitespace (committed).
//                    `governorate_code` is the governorate whose table lists the
//                    row; `Mohafaza_C` is where the locality sits, which differs
//                    for the Golan displaced units in Quneitra's table
//   maps/*.topojson  the embedded locality polygons, ≈ 27 MB (gitignored; --maps)
//
// Nothing at runtime talks to Power BI. `php artisan atlas:import
// admin-divisions` reads `districts.json`, which a person reviews against this
// snapshot with `scripts/atlas/crosswalk-admin-divisions.mjs`.
//
// It fails unless the national row is 70 / 300 / 158 / 573 / 725, every
// governorate's district and sub-district counts reproduce from its locality
// table, and every table returned as many rows as it holds.

import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { conceptualSchema, countRows, openReport, queryTable, resource } from './lib/powerbi.mjs'
import { countLocalities } from './lib/admin-divisions.mjs'
import { csvLine, normaliseText } from './lib/text.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')

export const REPORT_URL =
  'https://app.powerbi.com/view?r=eyJrIjoiZTI1NWRkZDAtMDAyYi00NzY0LWFhY2EtYzM0Y2QyYTg3ODNiIiwidCI6IjBhNTQ3MTVhLWU5YTYtNDU5My1iYmU0LTVlOGRiZTFlN2I5YiIsImMiOjl9'

/** The snapshot's date: the date in the report's own title. */
export const SNAPSHOT_DATE = '2025-07-30'
export const SNAPSHOT_DIR = join(ROOT, 'storage', 'app', 'seed_data', 'atlas', 'admin-divisions', SNAPSHOT_DATE)

/** The national row the snapshot must reproduce. */
export const NATIONAL = { districts: 70, subdistricts: 300, cities: 158, towns: 573, municipalities: 725 }

/** Locality tables, in the report's governorate order (code 02–14; Damascus has none). */
const LOCALITY_TABLES = [
  ['02', 'Aleppo_Table'],
  ['03', 'Ref_Dimashque_Table'],
  ['04', 'homs_Table'],
  ['05', 'Hama'],
  ['06', 'Lattakia_Table'],
  ['07', 'Edlib'],
  ['08', 'Hasaka_Table'],
  ['09', 'Der_Zor_Table'],
  ['10', 'Tartous_Table'],
  ['11', 'Raqa_Table'],
  ['12', 'Daraa_Table'],
  ['13', 'Sweida_Table'],
  ['14', 'Qunaitera_Table'],
]

/**
 * The locality columns written to `localities.csv`, when a table has them. The
 * tables also carry the report's helper columns (one-letter flags, per-class
 * duplicates of the name, running counts); those are presentation, not data.
 */
export const LOCALITY_COLUMNS = [
  'CODE',
  'CODE_Base',
  'Mohafaza',
  'Mohafaza_C',
  'Manteka',
  'Nahia',
  'Tajamoaat',
  'التصنيف',
  'TYPE',
  'LINK',
  'Link_1',
  'Document_TajamoaaT',
  'Document_TajamoaaT_b',
  'Document_Nahia',
  'Document_Manteka',
  'NOTES',
  'Distance_Notes',
  'ملاحظة',
  'نازحين',
  'procedure',
  'الإجراء الحاصل',
  'Tajamoaat_T',
  'Manteka_T',
  'Nahia_T',
  'TYPE_T',
  'LINK_T',
  'Document_T',
  'Type_Ta3del',
]

const NATIONAL_TABLE = 'All_Syria1852025'
const NATIONAL_COLUMNS = {
  code: 'الكود',
  name: 'المحافظة',
  districts: 'عدد المناطق',
  subdistricts: 'عدد النواحي',
  cities: 'عدد المدن',
  towns: 'عدد البلدان',
  municipalities: 'عدد البلديات',
  total: 'المجموع',
}

function integer(value) {
  const n = Number(value)
  if (!Number.isInteger(n)) throw new Error(`Not an integer: ${value}`)

  return n
}

/** The per-governorate counts in the national table, keyed by code (`00` for the total). */
function nationalCounts(rows) {
  return Object.fromEntries(
    rows.map((row) => [
      row[NATIONAL_COLUMNS.code] ?? '00',
      {
        name: normaliseText(row[NATIONAL_COLUMNS.name]),
        ...Object.fromEntries(
          ['districts', 'subdistricts', 'cities', 'towns', 'municipalities', 'total'].map((key) => [key, integer(row[NATIONAL_COLUMNS[key]])]),
        ),
      },
    ]),
  )
}

async function main() {
  const withMaps = process.argv.includes('--maps')
  const report = await openReport(REPORT_URL)
  const schema = await conceptualSchema(report)

  const national = nationalCounts(await queryTable(report, NATIONAL_TABLE, schema[NATIONAL_TABLE]))
  for (const [key, expected] of Object.entries(NATIONAL)) {
    if (national['00']?.[key] !== expected) throw new Error(`National ${key}: expected ${expected}, the report says ${national['00']?.[key]}`)
  }

  const tables = {}
  const lines = [csvLine(['table', 'governorate_code', ...LOCALITY_COLUMNS])]
  for (const [code, table] of LOCALITY_TABLES) {
    const columns = schema[table]
    if (!columns) throw new Error(`The model has no table ${table}`)
    const wanted = LOCALITY_COLUMNS.filter((column) => columns.includes(column))
    for (const required of ['CODE', 'Mohafaza', 'Manteka', 'Nahia', 'Tajamoaat', 'التصنيف']) {
      if (!wanted.includes(required)) throw new Error(`${table} has no ${required} column`)
    }

    // The query groups on every column and counts each group; the total proves no row was lost.
    const rows = (await queryTable(report, table, wanted, 'Mohafaza')).map((row) =>
      Object.fromEntries(Object.entries(row).map(([key, value]) => [key, normaliseText(value)])),
    )
    const held = await countRows(report, table, 'Mohafaza')
    if (rows.length !== held) throw new Error(`${table}: read ${rows.length} rows, the table holds ${held}`)

    const counts = countLocalities(rows)
    const expected = national[code]
    for (const key of ['districts', 'subdistricts', 'cities', 'towns', 'municipalities']) {
      if (counts[key] !== expected[key]) throw new Error(`${table}: ${counts[key]} ${key} counted, the national table says ${expected[key]}`)
    }

    rows.sort((a, b) => (a.CODE ?? '').localeCompare(b.CODE ?? '') || (a.Tajamoaat ?? '').localeCompare(b.Tajamoaat ?? '', 'ar'))
    for (const row of rows) lines.push(csvLine([table, code, ...LOCALITY_COLUMNS.map((column) => row[column] ?? '')]))
    tables[table] = { governorate_code: code, rows: rows.length, ...counts }
    console.log(`${table.padEnd(20)} ${String(rows.length).padStart(5)} rows  ${counts.districts} districts  ${counts.subdistricts} sub-districts`)
  }

  const neighbourhoods = await queryTable(report, 'Damascus_Ahiaa', ['MANTEKA', 'HAI'])

  mkdirSync(SNAPSHOT_DIR, { recursive: true })
  const csv = `${lines.join('\n')}\n`
  writeFileSync(join(SNAPSHOT_DIR, 'localities.csv'), csv)

  const maps = report.resources.filter((item) => item.name.endsWith('.json'))
  if (withMaps) {
    mkdirSync(join(SNAPSHOT_DIR, 'maps'), { recursive: true })
    for (const item of maps) {
      const name = item.name.replace(/\d*\.json$/, '').replace(/_$/, '')
      writeFileSync(join(SNAPSHOT_DIR, 'maps', `${name}.topojson`), await resource(report, item))
      console.log(`map ${name}`)
    }
  }

  const summary = {
    comment: 'Generated by scripts/atlas/fetch-admin-divisions.mjs. Do not edit by hand.',
    url: REPORT_URL,
    title: report.title,
    model_id: report.modelId,
    last_refresh_time: report.lastRefreshTime,
    refreshable: report.refreshable,
    sections: report.sections,
    national,
    tables,
    damascus_neighbourhoods: neighbourhoods.length,
    maps: maps.map((item) => item.name).sort(),
    localities_sha256: createHash('sha256').update(csv).digest('hex'),
  }
  writeFileSync(join(SNAPSHOT_DIR, 'report.json'), `${JSON.stringify(summary, null, 2)}\n`)
  console.log(`Wrote ${SNAPSHOT_DIR}`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message)
    process.exit(1)
  })
}
