// Reads one sheet of an .xlsx workbook with `fflate`, the zip library the site
// already ships. Enough of SpreadsheetML for the data files the atlas fetches:
// shared and inline strings, numbers and booleans. Styles (dates included) are
// ignored, so a date cell comes back as its serial number.

import { strFromU8, unzipSync } from 'fflate'

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

/** Decodes the five XML entities and numeric character references. */
export function decodeXml(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, entity) => {
    if (entity[0] !== '#') return ENTITIES[entity.toLowerCase()]

    return String.fromCodePoint(entity[1] === 'x' || entity[1] === 'X' ? parseInt(entity.slice(2), 16) : parseInt(entity.slice(1), 10))
  })
}

/** The zero-based column of a cell reference (`A1` → 0, `AB12` → 27). */
export function columnIndex(ref) {
  let index = 0
  for (const char of ref) {
    const code = char.charCodeAt(0)
    if (code < 65 || code > 90) break
    index = index * 26 + (code - 64)
  }

  return index - 1
}

/** The text of a string item (`<si>` or `<is>`): its `<t>` runs joined, phonetic runs left out. */
function itemText(xml) {
  let text = ''
  for (const match of xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t(?:\s[^>]*)?\/>/g)) {
    text += decodeXml(match[1] ?? '')
  }

  return text
}

/** The sheet names of a workbook, in order. */
export function sheetNames(bytes) {
  const files = unzipSync(bytes, { filter: (file) => file.name === 'xl/workbook.xml' })

  return [...strFromU8(files['xl/workbook.xml']).matchAll(/<sheet\b[^>]*\bname="([^"]*)"/g)].map((m) => decodeXml(m[1]))
}

/**
 * The rows of one sheet as arrays of cell values (string, number, boolean or
 * null), the first row included. Empty cells are null; trailing empty cells
 * are dropped.
 */
export function readSheet(bytes, name) {
  const files = unzipSync(bytes, {
    filter: (file) => file.name === 'xl/workbook.xml' || file.name === 'xl/_rels/workbook.xml.rels' || file.name === 'xl/sharedStrings.xml' || file.name.startsWith('xl/worksheets/'),
  })
  const workbook = strFromU8(files['xl/workbook.xml'])
  const sheet = [...workbook.matchAll(/<sheet\b([^>]*)\/?>/g)].map((m) => m[1]).find((attrs) => decodeXml(/\bname="([^"]*)"/.exec(attrs)?.[1] ?? '') === name)
  if (!sheet) throw new Error(`The workbook has no sheet named "${name}" (it has: ${sheetNames(bytes).join(', ')})`)
  const rid = /\br:id="([^"]*)"/.exec(sheet)?.[1]
  const rels = strFromU8(files['xl/_rels/workbook.xml.rels'])
  const target = [...rels.matchAll(/<Relationship\b([^>]*)\/?>/g)].map((m) => m[1]).find((attrs) => /\bId="([^"]*)"/.exec(attrs)?.[1] === rid)
  const href = target && /\bTarget="([^"]*)"/.exec(target)?.[1]
  if (!href) throw new Error(`Sheet "${name}" has no part in the workbook relationships`)
  const path = href.startsWith('/') ? href.slice(1) : `xl/${href}`
  if (!files[path]) throw new Error(`Missing ${path}`)

  const shared = files['xl/sharedStrings.xml'] ? [...strFromU8(files['xl/sharedStrings.xml']).matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => itemText(m[1])) : []

  const rows = []
  for (const rowMatch of strFromU8(files[path]).matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    const row = []
    let next = 0
    for (const cell of (rowMatch[1] ?? '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cell[1]
      const ref = /\br="([A-Z]+)\d+"/.exec(attrs)?.[1]
      const column = ref ? columnIndex(ref) : next
      next = column + 1
      const type = /\bt="([^"]*)"/.exec(attrs)?.[1] ?? 'n'
      const body = cell[2] ?? ''
      const raw = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1]
      let value = null
      if (type === 's') value = raw === undefined ? null : shared[Number(raw)]
      else if (type === 'inlineStr') value = itemText(/<is>([\s\S]*?)<\/is>/.exec(body)?.[1] ?? '')
      else if (type === 'str') value = raw === undefined ? null : decodeXml(raw)
      else if (type === 'b') value = raw === undefined ? null : raw === '1'
      else if (type === 'e') value = null
      else value = raw === undefined || raw === '' ? null : Number(raw)
      while (row.length < column) row.push(null)
      row[column] = value === '' ? null : value
    }
    while (row.length && row[row.length - 1] === null) row.pop()
    rows.push(row)
  }

  return rows
}

/** One sheet as objects keyed by its header row (the first row whose first cell is not empty). */
export function readSheetObjects(bytes, name) {
  const rows = readSheet(bytes, name)
  const headerAt = rows.findIndex((row) => row.length && row[0] !== null)
  if (headerAt < 0) return { header: [], rows: [] }
  const header = rows[headerAt].map((cell) => (cell === null ? null : String(cell).trim()))

  return {
    header,
    rows: rows
      .slice(headerAt + 1)
      .filter((row) => row.some((cell) => cell !== null))
      .map((row) => Object.fromEntries(header.map((key, i) => [key, row[i] ?? null]).filter(([key]) => key !== null))),
  }
}
