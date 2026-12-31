// The official administrative-divisions report's rules, shared by the fetch
// script (which checks the snapshot against the report's national table), the
// crosswalk helper and the tests (which check districts.json against the
// snapshot).

/**
 * A unit for the displaced of the Golan («… - نازحين»). Quneitra's table lists
 * them under the host governorate's district and sub-district, where they sit
 * on the ground, while they belong to Quneitra administratively.
 */
export function isDisplacedUnit(row) {
  return /نازحين/.test(row.TYPE ?? '') || /نازحين/.test(row['التصنيف'] ?? '')
}

/**
 * The administrative-unit class of a locality row: `city`, `town` or
 * `municipality`, or `null` for a plain locality (تجمع), an occupied one, a
 * note, or a host table's copy of a Golan displaced unit (class «نازحين»; the
 * unit itself is counted in Quneitra's table, class «وحدات إداريةنازحين»).
 */
export function unitClass(row) {
  const kind = row['التصنيف']
  if (kind === 'مدينة') return 'city'
  if (kind === 'بلدة') return 'town'
  if (kind === 'بلدية') return 'municipality'
  if (kind === 'وحدات إداريةنازحين') {
    if (/^بلدة/.test(row.TYPE ?? '')) return 'town'
    if (/^بلدية/.test(row.TYPE ?? '')) return 'municipality'
    throw new Error(`Displaced unit ${row.CODE} has an unknown type: ${row.TYPE}`)
  }

  return null
}

/**
 * Districts, sub-districts and units counted from one governorate's locality
 * rows. A unit is counted once by name, because a few are drawn as two
 * localities (Idlib's «القنية واليعقوبية» is one municipality and two rows).
 * Displaced units count toward the governorate that lists them, never toward
 * the host district they sit in.
 */
export function countLocalities(rows) {
  const districts = new Set()
  const subdistricts = new Set()
  const units = { city: new Set(), town: new Set(), municipality: new Set() }
  const classes = {}
  for (const row of rows) {
    if (row.Manteka && !isDisplacedUnit(row)) districts.add(row.Manteka)
    if (row.Manteka && row.Nahia && !isDisplacedUnit(row)) subdistricts.add(`${row.Manteka}|${row.Nahia}`)
    const kind = unitClass(row)
    if (kind) units[kind].add(`${row.Manteka}|${row.Nahia}|${row.Tajamoaat}`)
    const label = row['التصنيف'] ?? ''
    classes[label] = (classes[label] ?? 0) + 1
  }

  return {
    districts: districts.size,
    subdistricts: subdistricts.size,
    cities: units.city.size,
    towns: units.town.size,
    municipalities: units.municipality.size,
    classes,
  }
}

/**
 * Each official district's sub-districts and counts, from the locality rows,
 * keyed `<governorate code>|<district name>`. The governorate is the table
 * that lists the row (`governorate_code`); displaced units are left out.
 *   nahiyas         in the order of their first locality code
 *   cities, towns, municipalities   units, counted once by name
 *   localities      rows classed «تجمع»
 *   occupied        rows classed «محتلة» (the occupied Golan)
 */
export function districtFacts(rows) {
  const districts = new Map()
  for (const row of rows) {
    if (isDisplacedUnit(row) || !row.Manteka || !row.Nahia) continue
    const key = `${row.governorate_code}|${row.Manteka}`
    if (!districts.has(key)) {
      districts.set(key, { nahiyas: new Map(), units: { city: new Set(), town: new Set(), municipality: new Set() }, localities: 0, occupied: 0 })
    }
    const district = districts.get(key)
    const code = row.CODE ?? ''
    if (!district.nahiyas.has(row.Nahia) || code < district.nahiyas.get(row.Nahia)) district.nahiyas.set(row.Nahia, code)
    const kind = unitClass(row)
    if (kind) district.units[kind].add(`${row.Nahia}|${row.Tajamoaat}`)
    if (row['التصنيف'] === 'تجمع') district.localities++
    if (row['التصنيف'] === 'محتلة') district.occupied++
  }

  return new Map(
    [...districts].map(([key, d]) => [
      key,
      {
        nahiyas: [...d.nahiyas].sort((a, b) => a[1].localeCompare(b[1])).map(([name]) => name),
        counts: {
          cities: d.units.city.size,
          towns: d.units.town.size,
          municipalities: d.units.municipality.size,
          localities: d.localities,
          occupied: d.occupied,
        },
      },
    ]),
  )
}
