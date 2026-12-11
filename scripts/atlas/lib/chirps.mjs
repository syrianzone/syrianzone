// CHIRPS v2.0 dekadal rainfall over Syria, read straight from the Climate
// Hazards Center's server, and averaged over each official district.
//
// The CHC serves every dekad from 1981 as an uncompressed GeoTIFF (float32,
// 7200 × 2000 cells of 0.05°, one row per strip): the final ones under
// `global_dekad_EWX/data/`, the preliminary newest ones under
// `prelim/global_dekad/tifs/`. Because they are uncompressed, Syria's few
// hundred cells are fetched with one HTTP request of byte ranges, about 60 KB
// a dekad, instead of the 14 MB file. WFP's subnational figures
// (`lib/rainfall.mjs`) are computed from the same CHIRPS v2.0 cells, which is
// what lets `fetch-chirps.mjs` check our district means against WFP's.

import { insidePolygon } from '../../lib/geo.mjs'
import { polygonsOf } from './geometry.mjs'

export const CHC = 'https://data.chc.ucsb.edu/products/CHIRPS/v2.0'
export const LANDING_URL = 'https://www.chc.ucsb.edu/data/chirps'

/** The cells read: Syria with a margin, [minLon, minLat, maxLon, maxLat]. */
export const SYRIA_BOX = [35.5, 32.2, 42.5, 37.5]

/** The years WFP's long-term average (`rfh_avg`) spans; our normals use the same, so they compare. */
export const NORMAL_YEARS = [1989, 2018]

/** The dekad starting on `date` (`YYYY-MM-01/11/21`) as `{ year, month, dekad }`, dekad 1–3. */
export function dekadOf(date) {
  const [year, month, day] = date.split('-').map(Number)
  if (![1, 11, 21].includes(day)) throw new Error(`${date} does not start a dekad`)

  return { year, month, dekad: (day - 1) / 10 + 1 }
}

/** The dekad `count` dekads before `date` (negative: after). */
export function dekadsBefore(date, count) {
  const { year, month, dekad } = dekadOf(date)
  const index = year * 36 + (month - 1) * 3 + (dekad - 1) - count
  const y = Math.floor(index / 36)
  const m = Math.floor((index % 36) / 3) + 1
  const d = (index % 3) * 10 + 1

  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

/** The URL of a dekad's final GeoTIFF. */
export function finalUrl(date) {
  const { year, month, dekad } = dekadOf(date)

  return `${CHC}/global_dekad_EWX/data/data.${year}.${String(month).padStart(2, '0')}${dekad}.tiff`
}

/** The URL of a dekad's preliminary GeoTIFF. */
export function prelimUrl(date) {
  const { year, month, dekad } = dekadOf(date)

  return `${CHC}/prelim/global_dekad/tifs/chirps-v2.0.${year}.${String(month).padStart(2, '0')}.${dekad}.tif`
}

const TAG = { width: 256, height: 257, bits: 258, compression: 259, stripOffsets: 273, rowsPerStrip: 278, sampleFormat: 339, scale: 33550, tiepoint: 33922, noData: 42113 }
const TYPE_SIZE = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 11: 4, 12: 8, 16: 8 }

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** A ranged GET. The CHC answers bursts with 429: wait as told (or 5, 10, 20 … s) and retry, six times at most. */
async function range(url, ranges) {
  for (let attempt = 0; ; attempt++) {
    const response = await fetch(url, { headers: { Range: `bytes=${ranges.map(([a, b]) => `${a}-${b}`).join(',')}` } })
    if (response.status === 206) {
      return {
        type: response.headers.get('content-type') ?? '',
        total: Number(/\/(\d+)/.exec(response.headers.get('content-range') ?? '')?.[1] ?? Number.NaN),
        bytes: new Uint8Array(await response.arrayBuffer()),
      }
    }
    await response.body?.cancel()
    if (![429, 502, 503, 504].includes(response.status) || attempt === 5) throw new Error(`GET ${url} (ranges) → HTTP ${response.status}`)
    await sleep(Math.max(Number(response.headers.get('retry-after')) || 0, 5 * 2 ** attempt) * 1000)
  }
}

/** The parts of a `multipart/byteranges` body as `{ start, bytes }`. */
export function parseByteranges(type, body) {
  const boundary = /boundary=("?)([^";]+)\1/.exec(type)?.[2]
  if (!boundary) throw new Error(`Not a multipart/byteranges response: ${type}`)
  const text = new TextDecoder('latin1').decode(body)
  const parts = []
  let at = text.indexOf(`--${boundary}`)
  while (at !== -1) {
    const headEnd = text.indexOf('\r\n\r\n', at)
    if (headEnd === -1) break
    const match = /content-range:\s*bytes (\d+)-(\d+)\/(\d+)/i.exec(text.slice(at, headEnd))
    if (!match) break
    const start = Number(match[1])
    const length = Number(match[2]) - start + 1
    parts.push({ start, total: Number(match[3]), bytes: body.subarray(headEnd + 4, headEnd + 4 + length) })
    at = text.indexOf(`--${boundary}`, headEnd + 4 + length)
  }

  return parts
}

/** The image file directory of a little-endian TIFF whose IFD lies at `offset`, as tag → value(s). */
async function readIfd(url, offset) {
  const { bytes } = await range(url, [[offset, offset + 65535]])
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const read = (type, at) =>
    type === 3 ? view.getUint16(at, true) : type === 4 ? view.getUint32(at, true) : type === 12 ? view.getFloat64(at, true) : type === 2 ? view.getUint8(at) : null
  const tags = {}
  const outside = []
  for (let i = 0, n = view.getUint16(0, true); i < n; i++) {
    const entry = 2 + i * 12
    const tag = view.getUint16(entry, true)
    const type = view.getUint16(entry + 2, true)
    const count = view.getUint32(entry + 4, true)
    const size = (TYPE_SIZE[type] ?? 1) * count
    const at = size <= 4 ? entry + 8 : view.getUint32(entry + 8, true) - offset
    if (at + size > bytes.byteLength) {
      outside.push(tag)
      continue
    }
    const values = Array.from({ length: count }, (_, k) => read(type, at + k * (TYPE_SIZE[type] ?? 1)))
    tags[tag] = type === 2 ? String.fromCharCode(...values).replace(/\0+$/, '') : count === 1 ? values[0] : values
  }
  for (const tag of [TAG.stripOffsets, TAG.scale, TAG.tiepoint]) {
    if (outside.includes(tag)) throw new Error(`${url}: TIFF tag ${tag} lies outside the bytes read`)
  }

  return tags
}

/** A file's cell layout: where each row starts, the grid, the no-data value. */
async function readLayout(url) {
  const head = await range(url, [[0, 7]])
  const view = new DataView(head.bytes.buffer, head.bytes.byteOffset, 8)
  if (view.getUint16(0, false) !== 0x4949 || view.getUint16(2, true) !== 42) throw new Error(`${url} is not a little-endian TIFF`)
  const tags = await readIfd(url, view.getUint32(4, true))
  if (tags[TAG.compression] !== 1 || tags[TAG.bits] !== 32 || tags[TAG.sampleFormat] !== 3) {
    throw new Error(`${url}: expected uncompressed float32 cells (compression ${tags[TAG.compression]}, ${tags[TAG.bits]} bits, format ${tags[TAG.sampleFormat]})`)
  }
  const [step, stepY] = tags[TAG.scale]
  if (Math.abs(step - 0.05) > 1e-6 || Math.abs(stepY - 0.05) > 1e-6) throw new Error(`${url}: cells of ${step}° × ${stepY}°, expected 0.05°`)
  const [, , , originLon, originLat] = tags[TAG.tiepoint]

  return {
    size: head.total,
    width: tags[TAG.width],
    rowsPerStrip: tags[TAG.rowsPerStrip] ?? tags[TAG.height],
    offsets: [tags[TAG.stripOffsets]].flat(),
    step,
    originLon,
    originLat,
    noData: tags[TAG.noData] !== undefined ? Number(tags[TAG.noData]) : -9999,
  }
}

/**
 * Reads dekads from the CHC. The files of one folder share a layout, so it is
 * read once per folder, and a file whose size differs has its own read again:
 * after that, each dekad costs one request.
 */
export function chirpsReader() {
  const layouts = new Map()

  /**
   * One dekad's cells inside `box`: `{ originLon, originLat, step, width, height, values }`,
   * `values` a Float32Array row by row from the north-west cell, NaN where the
   * file has no data. Fails unless the file is the uncompressed float32 strip
   * layout described above.
   */
  async function readWindow(url, box = SYRIA_BOX) {
    const folder = url.slice(0, url.lastIndexOf('/'))
    if (!layouts.has(folder)) layouts.set(folder, await readLayout(url))
    let layout = layouts.get(folder)
    for (;;) {
      const { width, rowsPerStrip, offsets, step, originLon, originLat, noData } = layout
      const [minLon, minLat, maxLon, maxLat] = box
      const x0 = Math.floor((minLon - originLon) / step)
      const x1 = Math.ceil((maxLon - originLon) / step)
      const y0 = Math.floor((originLat - maxLat) / step)
      const y1 = Math.ceil((originLat - minLat) / step)
      const rowOffset = (row) => offsets[Math.floor(row / rowsPerStrip)] + (row % rowsPerStrip) * width * 4 + x0 * 4
      const ranges = []
      for (let row = y0; row < y1; row++) ranges.push([rowOffset(row), rowOffset(row) + (x1 - x0) * 4 - 1])

      const { type, bytes } = await range(url, ranges)
      const parts = parseByteranges(type, bytes)
      if (parts.some((part) => part.total !== layout.size)) {
        layout = await readLayout(url)
        continue
      }
      const byStart = new Map(parts.map((part) => [part.start, part.bytes]))
      const values = new Float32Array((x1 - x0) * (y1 - y0))
      ranges.forEach(([start], i) => {
        const part = byStart.get(start)
        if (!part || part.byteLength !== (x1 - x0) * 4) throw new Error(`${url}: row ${y0 + i} missing from the response`)
        const row = new DataView(part.buffer, part.byteOffset, part.byteLength)
        for (let x = 0; x < x1 - x0; x++) {
          const value = row.getFloat32(x * 4, true)
          values[i * (x1 - x0) + x] = value === noData || value < 0 ? Number.NaN : value
        }
      })

      return { originLon: originLon + x0 * step, originLat: originLat - y0 * step, step, width: x1 - x0, height: y1 - y0, values }
    }
  }

  return { readWindow }
}

/**
 * For each feature (`properties.id`), the indices into a window's cells whose
 * centres fall inside it. A feature too small to hold a cell centre takes the
 * one cell its own centre falls in, so every district gets a value.
 */
export function cellsOf(features, window) {
  const { originLon, originLat, step, width, height } = window
  const out = new Map()
  for (const feature of features) {
    const polygons = polygonsOf(feature.geometry)
    let box = [Infinity, Infinity, -Infinity, -Infinity]
    for (const [outer] of polygons) {
      for (const [x, y] of outer) box = [Math.min(box[0], x), Math.min(box[1], y), Math.max(box[2], x), Math.max(box[3], y)]
    }
    const cells = []
    const cx0 = Math.max(0, Math.floor((box[0] - originLon) / step))
    const cx1 = Math.min(width - 1, Math.floor((box[2] - originLon) / step))
    const cy0 = Math.max(0, Math.floor((originLat - box[3]) / step))
    const cy1 = Math.min(height - 1, Math.floor((originLat - box[1]) / step))
    for (let y = cy0; y <= cy1; y++) {
      for (let x = cx0; x <= cx1; x++) {
        const point = [originLon + (x + 0.5) * step, originLat - (y + 0.5) * step]
        if (polygons.some((polygon) => insidePolygon(point, polygon))) cells.push(y * width + x)
      }
    }
    if (cells.length === 0) {
      const x = Math.floor(((box[0] + box[2]) / 2 - originLon) / step)
      const y = Math.floor((originLat - (box[1] + box[3]) / 2) / step)
      cells.push(y * width + x)
    }
    out.set(feature.properties.id, cells)
  }

  return out
}

/** The mean of a window's values over some cells, skipping cells without data; null when none has data. */
export function meanOver(values, cells) {
  let sum = 0
  let n = 0
  for (const cell of cells) {
    if (Number.isFinite(values[cell])) {
      sum += values[cell]
      n++
    }
  }

  return n ? sum / n : null
}
