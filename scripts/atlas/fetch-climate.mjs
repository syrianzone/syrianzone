// Snapshots monthly temperature and precipitation for the 14 governorate
// capitals from the Open-Meteo Historical Weather API (ERA5 reanalysis),
// from January 1991 to the last complete month.
//
//   node scripts/atlas/fetch-climate.mjs
//
// Writes, for the last month M:
//   storage/app/seed_data/atlas/climate/M/climate.csv       one row per capital and month (committed)
//   storage/app/seed_data/atlas/climate/M/provenance.json   the dataset row (committed)
//
// `php artisan atlas:import climate` computes the last 12 months against the
// 1991–2020 normal from it (doc 04 § F3). A capital is the `lat`/`lng` of its
// governorate in resources/data/governorates.json.
//
// One request per capital (35 years of two daily variables costs ≈ 190 of
// Open-Meteo's 600 calls a minute), paced by the API's rate-limit headers,
// so a run takes about five minutes. It fails when a day is missing.
// Data: https://open-meteo.com/en/docs/historical-weather-api, CC BY 4.0;
// contains modified Copernicus Climate Change Service information.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { sha256, today, writeJson } from './lib/hdx.mjs'
import { csvLine } from './lib/text.mjs'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
export const CLIMATE_DIR = join(ROOT, 'storage', 'app', 'seed_data', 'atlas', 'climate')
const API = 'https://archive-api.open-meteo.com/v1/archive'
export const FIRST_MONTH = '1991-01'
/** ERA5 reaches the archive about five days late: a month counts once it ended this many days ago. */
const LAG_DAYS = 6
const MODEL = 'era5'
const COLUMNS = ['governorate_id', 'month', 'temperature_mean_c', 'precipitation_mm', 'days']

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/** The last month that ended at least LAG_DAYS ago, as `YYYY-MM`. */
export function lastCompleteMonth(now = new Date()) {
  const cutoff = new Date(now.getTime() - LAG_DAYS * 86400000)
  const firstOfCutoffMonth = new Date(Date.UTC(cutoff.getUTCFullYear(), cutoff.getUTCMonth(), 1))
  const last = new Date(firstOfCutoffMonth.getTime() - 86400000)

  return last.toISOString().slice(0, 7)
}

/** The last day of a `YYYY-MM` month. */
function monthEnd(month) {
  const [year, m] = month.split('-').map(Number)

  return `${month}-${String(new Date(Date.UTC(year, m, 0)).getUTCDate()).padStart(2, '0')}`
}

/** Daily series → monthly rows; throws on a missing day. */
export function monthly(governorateId, daily) {
  const months = new Map()
  daily.time.forEach((date, i) => {
    const temperature = daily.temperature_2m_mean[i]
    const precipitation = daily.precipitation_sum[i]
    if (temperature === null || precipitation === null) throw new Error(`${governorateId}: no data for ${date}`)
    const key = date.slice(0, 7)
    const month = months.get(key) ?? { t: 0, p: 0, days: 0 }
    month.t += temperature
    month.p += precipitation
    month.days++
    months.set(key, month)
  })

  return [...months].map(([month, { t, p, days }]) => {
    const expected = Number(monthEnd(month).slice(8))
    if (days !== expected) throw new Error(`${governorateId}: ${month} has ${days} of ${expected} days`)

    return { governorate_id: governorateId, month, temperature_mean_c: (t / days).toFixed(2), precipitation_mm: p.toFixed(1), days }
  })
}

/** GET with Open-Meteo's rate limit respected: wait out the window when the next call would not fit, retry on 429. */
async function getJson(url, state) {
  for (let attempt = 0; attempt < 4; attempt++) {
    if (state.remaining !== null && state.remaining < state.cost) {
      const wait = Math.max(1000, state.reset * 1000 - Date.now() + 1000)
      console.log(`  waiting ${Math.round(wait / 1000)} s for the rate limit`)
      await sleep(wait)
    }
    const response = await fetch(url)
    state.remaining = Number(response.headers.get('x-ratelimit-remaining') ?? NaN)
    state.cost = Math.max(state.cost, Number(response.headers.get('x-ratelimit-cost') ?? 0))
    state.reset = Number(response.headers.get('x-ratelimit-reset') ?? 0)
    if (Number.isNaN(state.remaining)) state.remaining = null
    if (response.status === 429) {
      state.remaining = 0
      if (!state.reset) await sleep(60000)
      continue
    }
    const body = await response.json()
    if (!response.ok || body.error) throw new Error(`GET ${url} → HTTP ${response.status}: ${body.reason ?? ''}`)

    return body
  }
  throw new Error(`GET ${url}: still rate-limited after 4 attempts`)
}

async function main() {
  const governorates = JSON.parse(readFileSync(join(ROOT, 'resources', 'data', 'governorates.json'), 'utf8'))
  const last = lastCompleteMonth()
  const state = { remaining: null, cost: 200, reset: 0 }
  const rows = []
  const points = {}
  for (const governorate of governorates) {
    const params = new URLSearchParams({
      latitude: String(governorate.lat),
      longitude: String(governorate.lng),
      start_date: `${FIRST_MONTH}-01`,
      end_date: monthEnd(last),
      daily: 'temperature_2m_mean,precipitation_sum',
      models: MODEL,
      timezone: 'Asia/Damascus',
    })
    console.log(`${governorate.id} (${governorate.lat}, ${governorate.lng})`)
    const body = await getJson(`${API}?${params}`, state)
    rows.push(...monthly(governorate.id, body.daily))
    points[governorate.id] = { requested: [governorate.lat, governorate.lng], grid: [body.latitude, body.longitude], elevation_m: body.elevation }
  }

  const csv = `${[csvLine(COLUMNS), ...rows.map((row) => csvLine(COLUMNS.map((c) => row[c])))].join('\n')}\n`
  const out = join(CLIMATE_DIR, last)
  mkdirSync(out, { recursive: true })
  writeFileSync(join(out, 'climate.csv'), csv)
  writeJson(join(out, 'provenance.json'), {
    comment: 'Generated by scripts/atlas/fetch-climate.mjs. Do not edit by hand.',
    source: 'era5-climate',
    version: last,
    reference_period: `${FIRST_MONTH}/${last}`,
    title: 'Open-Meteo Historical Weather API (ERA5)',
    publisher: 'Open-Meteo',
    landing_url: 'https://open-meteo.com/en/docs/historical-weather-api',
    download_url: `${API}?daily=temperature_2m_mean,precipitation_sum&models=${MODEL}&timezone=Asia%2FDamascus`,
    licence: 'CC BY 4.0',
    attribution: 'Contains modified Copernicus Climate Change Service information',
    model: MODEL,
    published_at: null,
    retrieved_at: today(),
    sha256: sha256(new TextEncoder().encode(csv)),
    months: rows.length / governorates.length,
    points,
  })
  console.log(`Wrote ${rows.length} rows (${FIRST_MONTH} to ${last}) to ${out}`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message)
    process.exit(1)
  })
}
