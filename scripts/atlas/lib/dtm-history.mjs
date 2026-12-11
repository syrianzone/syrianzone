// IOM DTM Syria's earlier Baseline Assessment rounds, read for the atlas's
// "since round 2" history. Shared by `fetch-dtm-history.mjs` and its tests.
//
// The current round goes through lib/dtm.mjs, which pins one header and checks
// every row. The earlier workbooks were laid out differently from round to
// round (sheet names, header wording, coordinates or none, a location code
// called "Admin 4 Code"), so here each column has a few accepted spellings,
// and the history keeps only the five groups every round from round 2 reports:
// residents, IDPs, IDP returnees, and the two kinds of arrival from abroad,
// with the round's own total.
//
// Round 1 (February 2025) is left out: it was a different questionnaire
// (housing by tenure, returns counted from before November 2024), so its
// figures do not compare with the rounds after it.

/** The first round whose groups compare with today's. */
export const FIRST_ROUND = 2

/** The sheets that hold one row per location, in the order they are tried. */
const SHEETS = [/^short baseline$/i, /^baseline$/i, /^oct$/i]

const collapse = (text) => String(text ?? '').replace(/\s+/g, ' ').trim()

/**
 * Our column → its accepted headers (after collapsing whitespace, case
 * ignored). The counts never match an "only in <year>" column, nor the
 * combined "Arrivals" one.
 */
export const COLUMNS = {
  admin1_pcode: [/^(admin1Pcode|Governorate Pcode|Admin 1 Pcode)$/i],
  admin2_pcode: [/^(admin2Pcode|District Pcode|Admin 2 Pcode|Admin 2 Code)$/i],
  admin3_pcode: [/^(admin3Pcode|Sub-district Pcode|Admin 3 Pcode|Admin 3 Code)$/i],
  location_pcode: [/^Location ?Pcode$/i, /^Admin 4 Code$/i],
  lon: [/^(Longitude_x|Longitude)$/i],
  lat: [/^(Latitude_y|Latitude|Latittude)$/i],
  residents: [/^(Residents|New Residents|Residents\/Host Community)\b(?!.*only in)/i],
  idps: [/^IDPs\b(?!.*only in)/i],
  idp_returnees: [/^(IDP Returnees|Returnees)\b(?!.*only in)/i],
  arrivals_origin: [/^Arrivals from abroad to (their )?place of origin(?!.*only in)/i],
  arrivals_elsewhere: [/^Arrivals from abroad to another place(?!.*only in)/i],
  total_population: [/^Total Pop(ulation)?$/i],
}

/** Columns a round may lack: rounds 12, 14, 15 and 17 have no coordinates; round 12 no governorate code. */
const OPTIONAL = new Set(['admin1_pcode', 'lon', 'lat'])

export const GROUPS = ['residents', 'idps', 'idp_returnees', 'arrivals_origin', 'arrivals_elsewhere', 'total_population']

/** The columns of a committed `dtm-history/round-N/units.csv`. */
export const UNITS_COLUMNS = ['unit_id', ...GROUPS]

/** The workbook's sheet with one row per location. */
export function pickSheet(names) {
  for (const pattern of SHEETS) {
    const name = names.find((n) => pattern.test(n.trim()))
    if (name) return name
  }
  throw new Error(`No location sheet among ${names.join(', ')}`)
}

/**
 * Maps a location sheet's header. Each column takes the first of its patterns
 * with exactly one match; a required column with none fails, so a new layout
 * is read by a person first.
 */
export function mapHistoryHeader(header) {
  const map = {}
  const missing = []
  for (const [column, patterns] of Object.entries(COLUMNS)) {
    const found = patterns.map((p) => header.filter((name) => name !== null && p.test(collapse(name)))).find((matches) => matches.length === 1)
    if (found) map[column] = found[0]
    else if (!OPTIONAL.has(column)) missing.push(column)
  }
  if (missing.length) throw new Error(`No single column for ${missing.join(', ')}. Read the workbook before updating lib/dtm-history.mjs.`)

  return map
}

const count = (value) => {
  if (value === null || value === undefined || value === '') return 0
  const number = typeof value === 'number' ? value : Number(String(value).replace(/,/g, ''))
  if (!Number.isFinite(number) || number < 0) return null

  return Math.round(number)
}

/** A DTM location code: a community `C1234`, a neighbourhood `C1767-10` or `N123`, a camp `CP000364` (rounds 2–11). */
const LOCATION_CODE = /^(C|N|CP)\d+(-\d+)?$/

/**
 * The row's location code. A few rows of round 2 are shifted one cell: the
 * code sits under "Type of location" and the name under "Location Pcode".
 */
function locationCode(raw, value) {
  const shifted = Object.entries(raw).find(([key, cell]) => /type of location/i.test(key) && typeof cell === 'string' && LOCATION_CODE.test(cell.trim()))

  return shifted ? shifted[1].trim() : value
}

/** One sheet row in our columns, or `{ error }`. The governorate falls back to the district code's first four characters. */
export function historyRow(raw, map) {
  const text = (column) => (map[column] && raw[map[column]] !== null && raw[map[column]] !== undefined ? collapse(raw[map[column]]) : null)
  const coordinate = (column) => {
    const value = map[column] ? raw[map[column]] : null
    const number = typeof value === 'number' ? value : Number(value)

    return value !== null && value !== '' && Number.isFinite(number) && number !== 0 ? number : null
  }
  const row = {
    location_pcode: locationCode(raw, text('location_pcode')),
    admin2_pcode: text('admin2_pcode'),
    admin3_pcode: text('admin3_pcode'),
    lon: coordinate('lon'),
    lat: coordinate('lat'),
  }
  row.admin1_pcode = text('admin1_pcode') ?? row.admin2_pcode?.slice(0, 4) ?? null
  for (const column of GROUPS) {
    row[column] = count(raw[map[column]])
    if (row[column] === null) return { error: `${row.location_pcode}: ${column} is ${JSON.stringify(raw[map[column]])}` }
  }
  // Round 4's Total Population is a formula saved without its value: the total is then the groups' sum.
  const total = raw[map.total_population]
  if (total === null || total === undefined || total === '') row.total_population = GROUPS.slice(0, 5).reduce((sum, g) => sum + row[g], 0)
  if (!row.location_pcode || !/^SY\d{2}$/.test(row.admin1_pcode ?? '')) return { error: `a row without a location code or governorate: ${JSON.stringify(raw)}` }

  return { row }
}

/**
 * Places a historical location in an official district: the district the
 * newest round placed the same location code in (codes are stable across
 * rounds); failing that, the shared rule of lib/dtm.mjs (coordinates, then the
 * sub-district crosswalk). Returns `{ id, match }` or `{ id: null, reason }`.
 */
export function placeHistorical(row, { known, locate }) {
  const id = known.get(row.location_pcode)
  if (id && id.split('/')[0] === locate.governorateOf[row.admin1_pcode]) return { id, match: 'newest round' }

  return locate.place(row)
}

/**
 * Sums a round's located rows per governorate and per official district.
 * Rows that cannot be placed in a district count for their governorate only;
 * their number is reported, and the governorate's districts then add up to
 * less than it.
 *
 * Returns `{ units: Map<unitId, counts>, national, unplaced, mismatches }`,
 * where `mismatches` counts rows whose groups do not add up to the round's own
 * total (round 12 has many): the history keeps each column as published.
 */
export function aggregateRound(rows, { governorateOf, place }) {
  const units = new Map()
  const national = Object.fromEntries(GROUPS.map((g) => [g, 0]))
  let unplaced = 0
  let mismatches = 0
  const add = (unit, row) => {
    if (!units.has(unit)) units.set(unit, Object.fromEntries(GROUPS.map((g) => [g, 0])))
    const sums = units.get(unit)
    for (const g of GROUPS) sums[g] += row[g]
  }
  for (const row of rows) {
    const governorate = governorateOf[row.admin1_pcode]
    if (!governorate) throw new Error(`${row.location_pcode}: unknown governorate ${row.admin1_pcode}`)
    if (GROUPS.slice(0, 5).reduce((sum, g) => sum + row[g], 0) !== row.total_population) mismatches++
    for (const g of GROUPS) national[g] += row[g]
    add(`gov:${governorate}`, row)
    const placed = place(row)
    if (placed.id) add(`dist:${placed.id}`, row)
    else unplaced++
  }

  return { units, national, unplaced, mismatches }
}
