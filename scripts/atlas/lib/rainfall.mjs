// WFP, "Syrian Arab Republic: Rainfall Indicators at Subnational Level"
// (CHIRPS): the columns the atlas reads and the rainy season it keeps.
// Shared by `fetch-rainfall.mjs` and its tests.

/** The header of `syr-rainfall-subnat-5ytd.csv`, pinned: a change fails the fetch. */
export const HEADER = ['date', 'adm_level', 'adm_id', 'PCODE', 'n_pixels', 'rfh', 'rfh_avg', 'r1h', 'r1h_avg', 'r3h', 'r3h_avg', 'rfq', 'r1q', 'r3q', 'version']

/**
 * `final` rows are CHIRPS final; `prelim` rows are CHIRPS preliminary, the
 * last few dekads, replaced by final ones in a later release. Both are
 * observations (a forecast would be neither), so both are kept, and the
 * provenance records where the preliminary ones begin.
 */
export const VERSIONS = ['final', 'prelim']

/** The Syrian rainy season starts on 1 September: the season holding a dekad starts on the 1 September on or before it. */
export function seasonStart(date) {
  const [year, month] = date.split('-').map(Number)

  return `${month >= 9 ? year : year - 1}-09-01`
}

/** The last day of the dekad starting on `date` (the 1st, 11th or 21st). */
export function dekadEnd(date) {
  const [year, month, day] = date.split('-').map(Number)
  if (day < 21) return `${date.slice(0, 8)}${String(day + 9).padStart(2, '0')}`
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate()

  return `${date.slice(0, 8)}${String(last).padStart(2, '0')}`
}

/** The dekads from `start` to `end` inclusive (`YYYY-MM-01/11/21`). */
export function dekadsBetween(start, end) {
  const dekads = []
  let [year, month] = start.split('-').map(Number)
  for (;;) {
    for (const day of ['01', '11', '21']) {
      const date = `${year}-${String(month).padStart(2, '0')}-${day}`
      if (date >= start && date <= end) dekads.push(date)
    }
    if (`${year}-${String(month).padStart(2, '0')}` >= end.slice(0, 7)) break
    month++
    if (month > 12) {
      month = 1
      year++
    }
  }

  return dekads
}

/**
 * The rows of the current season (the season of the newest dekad), checked:
 * the header is the pinned one, every version is known, every unit has every
 * dekad of the season, and the season has at least one final dekad. Returns
 * the rows (as the source's objects) and the season's facts.
 */
export function currentSeason(header, rows, { governoratePcodes }) {
  if (header.join(',') !== HEADER.join(',')) {
    throw new Error(`WFP rainfall header changed:\n  was ${HEADER.join(',')}\n  now ${header.join(',')}\nRead the source before updating lib/rainfall.mjs.`)
  }
  for (const row of rows) {
    if (!VERSIONS.includes(row.version)) throw new Error(`Unknown version "${row.version}" (${row.PCODE} ${row.date}); expected ${VERSIONS.join(' or ')}`)
  }
  const latest = rows.reduce((max, row) => (row.date > max ? row.date : max), '')
  const start = seasonStart(latest)
  const season = rows.filter((row) => row.date >= start)
  if (!season.some((row) => row.version === 'final')) throw new Error(`No final rows for the season from ${start}: wait for the next release`)

  const dekads = dekadsBetween(start, latest)
  const units = new Map()
  for (const row of season) {
    const key = `${row.adm_level}:${row.PCODE}`
    const dates = units.get(key) ?? new Set()
    if (dates.has(row.date)) throw new Error(`${key} ${row.date}: the dekad is given twice`)
    dates.add(row.date)
    units.set(key, dates)
    for (const column of ['rfh', 'rfh_avg', 'r3q']) {
      if (row[column] === null || !Number.isFinite(Number(row[column])) || Number(row[column]) < 0) throw new Error(`${row.PCODE} ${row.date}: ${column} is ${row[column]}`)
    }
  }
  for (const [key, dates] of units) {
    const missing = dekads.filter((date) => !dates.has(date))
    if (missing.length) throw new Error(`${key} lacks the dekads ${missing.join(', ')}`)
  }
  const governorates = [...units.keys()].filter((key) => key.startsWith('1:')).map((key) => key.slice(2))
  const missing = governoratePcodes.filter((pcode) => !governorates.includes(pcode))
  if (missing.length) throw new Error(`No rainfall for the governorates ${missing.join(', ')}`)

  const prelim = season.filter((row) => row.version === 'prelim').map((row) => row.date)

  return {
    rows: season.sort((a, b) => Number(a.adm_level) - Number(b.adm_level) || a.PCODE.localeCompare(b.PCODE) || a.date.localeCompare(b.date)),
    season: {
      start,
      latest_dekad: latest,
      end: dekadEnd(latest),
      dekads: dekads.length,
      prelim_from: prelim.length ? prelim.reduce((min, date) => (date < min ? date : min)) : null,
      governorates: governorates.length,
      districts: [...units.keys()].filter((key) => key.startsWith('2:')).length,
    },
  }
}
