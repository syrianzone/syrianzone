// IOM DTM Syria, Baseline Assessment: the sheet the atlas reads, its columns,
// and the rule that places each location in an official district. Shared by
// `fetch-dtm.mjs` and the tests that re-check the committed snapshot.

/** The sheet with one row per location (the other, "Dataset", is the full questionnaire). */
export const SHEET = 'Short baseline'

const YEAR = '(\\d{4})'

/**
 * Our column → the source header, matched after collapsing whitespace and
 * ignoring case. A header that no longer matches fails the fetch, so a
 * renamed or re-defined column is read by a person before it is imported.
 */
export const COLUMNS = {
  admin1_pcode: /^admin1Pcode$/i,
  admin2_pcode: /^admin2Pcode$/i,
  admin3_pcode: /^admin3Pcode$/i,
  admin4_pcode: /^admin4Pcode$/i,
  location_pcode: /^Location Pcode$/i,
  location_type: /^location Type$/i,
  name_en: /^Location Name$/i,
  lon: /^Longitude_x$/i,
  lat: /^Latitude_y$/i,
  residents: /^Residents$/i,
  idps: /^IDPs$/i,
  idp_returnees: /^IDP Returnees from December 2024 until now$/i,
  idp_returnees_year: new RegExp(`^IDP Returnees only in ${YEAR}$`, 'i'),
  arrivals_origin: /^Arrivals from abroad to place of origin ?from December 2024 until now$/i,
  arrivals_origin_year: new RegExp(`^Arrivals from abroad to place of origin only in ${YEAR}$`, 'i'),
  arrivals_elsewhere: /^Arrivals from abroad to another place from December 2024 until now$/i,
  arrivals_elsewhere_year: new RegExp(`^Arrivals from abroad to another place only in ${YEAR}$`, 'i'),
  total_population: /^Total Population$/i,
}

/** The count columns; `total_population` is the sum of the first five. */
export const COMPONENTS = ['residents', 'idps', 'idp_returnees', 'arrivals_origin', 'arrivals_elsewhere']
export const COUNTS = [...COMPONENTS, 'idp_returnees_year', 'arrivals_origin_year', 'arrivals_elsewhere_year', 'total_population']

/** The columns of the committed `locations.csv`, in order. */
export const CSV_COLUMNS = [
  'location_pcode',
  'location_type',
  'name_en',
  'admin1_pcode',
  'admin2_pcode',
  'admin3_pcode',
  'admin4_pcode',
  'lon',
  'lat',
  'district_id',
  'district_match',
  ...COUNTS,
]

const collapse = (text) => String(text ?? '').replace(/\s+/g, ' ').trim()

/**
 * Maps the sheet's header to our columns. Returns `{ map, year }`, where `year`
 * is the calendar year the "only in" columns cover; throws on a missing or
 * ambiguous column.
 */
export function mapHeader(header) {
  const map = {}
  const years = new Set()
  for (const [column, pattern] of Object.entries(COLUMNS)) {
    const matches = header.filter((name) => name !== null && pattern.test(collapse(name)))
    if (matches.length !== 1) {
      throw new Error(`DTM header: ${matches.length === 0 ? 'no' : 'more than one'} column for ${column} (${pattern}). The source changed: read it before updating lib/dtm.mjs.`)
    }
    map[column] = matches[0]
    const year = pattern.exec(collapse(matches[0]))?.[1]
    if (year) years.add(Number(year))
  }
  if (years.size !== 1) throw new Error(`DTM header: the "only in <year>" columns name different years (${[...years].join(', ')})`)

  return { map, year: [...years][0] }
}

/**
 * One sheet row in our columns. A blank count is 0 (the sheet leaves the
 * year-to-date columns blank where nobody arrived); anything else that is not
 * a whole number ≥ 0 throws. Coordinates are numbers or null.
 */
export function normaliseRow(raw, map) {
  const row = {}
  for (const column of ['admin1_pcode', 'admin2_pcode', 'admin3_pcode', 'admin4_pcode', 'location_pcode', 'location_type', 'name_en']) {
    const value = raw[map[column]]
    row[column] = value === null || value === undefined ? null : collapse(value)
  }
  for (const column of ['lon', 'lat']) {
    const value = raw[map[column]]
    row[column] = typeof value === 'number' && Number.isFinite(value) && value !== 0 ? value : null
  }
  for (const column of COUNTS) {
    const value = raw[map[column]] ?? 0
    if (!Number.isInteger(value) || value < 0) throw new Error(`${row.location_pcode}: ${column} is ${JSON.stringify(value)}, not a count`)
    row[column] = value
  }
  if (!row.location_pcode || !/^SY\d{2}$/.test(row.admin1_pcode ?? '') || !/^SY\d{4}$/.test(row.admin2_pcode ?? '') || !/^SY\d{6}$/.test(row.admin3_pcode ?? '')) {
    throw new Error(`A row has no location pcode or an unexpected admin pcode: ${JSON.stringify(raw)}`)
  }
  const sum = COMPONENTS.reduce((total, column) => total + row[column], 0)
  if (sum !== row.total_population) {
    throw new Error(`${row.location_pcode}: residents + IDPs + IDP returnees + arrivals = ${sum}, but Total Population = ${row.total_population}`)
  }

  return row
}

/** `Syrian Arab Republic - Baseline Assessment - Round 20 - Sept 2026` → `{ round: 20, period: '2026-09' }`. */
export function parseRoundName(name) {
  const match = /Baseline Assessment\s*-\s*Round\s+(\d+)\s*-\s*([A-Za-z]+)\.?\s+(\d{4})/.exec(name ?? '')
  if (!match) return null
  const month = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(match[2].slice(0, 3).toLowerCase())
  if (month < 0) return null

  return { round: Number(match[1]), period: `${match[3]}-${String(month + 1).padStart(2, '0')}` }
}

/** The newest "Baseline Assessment - Round N" resource of the HDX dataset. */
export function newestRound(resources) {
  return resources
    .map((resource) => ({ resource, ...parseRoundName(resource.name) }))
    .filter((item) => item.round)
    .sort((a, b) => b.round - a.round)[0]
}

/**
 * Places a location in an official district. In order:
 *
 *   inside / nearest   its coordinates, by the shared point rule
 *                      (`assign-district.mjs`), among the districts of the
 *                      governorate DTM codes it in;
 *   swapped            the same with longitude and latitude exchanged, when
 *                      that lands inside one (a few rows have them reversed);
 *   admin3             no usable coordinates: the district the crosswalk gives
 *                      its OCHA sub-district, unless that sub-district is split.
 *
 * Returns `{ id, match }`, or `{ id: null, reason }`.
 */
export function locateDistrict(row, { assigner, governorateOf, crosswalk }) {
  const governorate = governorateOf[row.admin1_pcode]
  if (!governorate) return { id: null, reason: `unknown governorate ${row.admin1_pcode}` }
  const reasons = []
  if (row.lon !== null && row.lat !== null) {
    const direct = assigner.assign([row.lon, row.lat], { governorate })
    if (direct.id) return { id: direct.id, match: direct.match }
    reasons.push(direct.reason)
    const swapped = assigner.assign([row.lat, row.lon], { governorate })
    if (swapped.id && swapped.match === 'inside') return { id: swapped.id, match: 'swapped' }
  } else reasons.push('no coordinates')

  const viaAdmin3 = crosswalk.admin3[row.admin3_pcode]
  if (viaAdmin3 && viaAdmin3.split('/')[0] === governorate) return { id: viaAdmin3, match: 'admin3' }
  if (crosswalk.splits.some((split) => split.admin3 === row.admin3_pcode)) reasons.push(`${row.admin3_pcode} is split between districts`)

  return { id: null, reason: reasons.join('; ') }
}
