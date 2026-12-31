// Text helpers shared by the atlas data scripts.

/** Trims and collapses whitespace (including non-breaking and zero-width); `null` stays `null`. */
export function normaliseText(value) {
  if (value === null || value === undefined) return null
  const text = String(value)
    .normalize('NFC')
    .replace(/[​-‏‪-‮⁦-⁩﻿]/g, '')
    .replace(/[\s ]+/g, ' ')
    .trim()

  return text === '' ? null : text
}

/**
 * An Arabic place name folded for matching, never for display: alif and hamza
 * forms, ta marbuta, alif maqsura and diacritics folded; tatweel, punctuation
 * and the words «مركز / ناحية / منطقة / مدينة» and the article removed.
 */
export function foldName(value) {
  return (normaliseText(value) ?? '')
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^ء-ي0-9 ]/g, ' ')
    .split(' ')
    .filter((word) => word && !['مركز', 'ناحيه', 'منطقه', 'مدينه'].includes(word))
    .map((word) => (word.startsWith('ال') && word.length > 3 ? word.slice(2) : word))
    .join('')
}

/** One CSV line (RFC 4180 quoting). */
export function csvLine(values) {
  return values
    .map((value) => {
      const text = value === null || value === undefined ? '' : String(value)

      return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
    })
    .join(',')
}

/** Parses RFC 4180 CSV text into objects keyed by the header row. */
export function parseCsv(text) {
  const rows = []
  let row = []
  let field = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const char = text[i]
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"'
        i++
      } else if (char === '"') quoted = false
      else field += char
    } else if (char === '"') quoted = true
    else if (char === ',') {
      row.push(field)
      field = ''
    } else if (char === '\n') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else if (char !== '\r') field += char
  }
  if (field !== '' || row.length) {
    row.push(field)
    rows.push(row)
  }
  const [header, ...body] = rows

  return body.map((values) => Object.fromEntries(header.map((name, i) => [name, values[i] === '' ? null : values[i]])))
}
