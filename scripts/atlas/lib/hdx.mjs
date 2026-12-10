// The Humanitarian Data Exchange (HDX) CKAN API, as the atlas fetch scripts use
// it: a dataset's metadata through `package_show`, and a resource's bytes with
// their SHA-256. Every dataset the atlas cites from HDX goes through here, so
// the provenance fields are read the same way for each.

import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const HDX = 'https://data.humdata.org'

/** A dataset's metadata (`result` of `package_show`). */
export async function packageShow(dataset) {
  const response = await fetch(`${HDX}/api/3/action/package_show?id=${encodeURIComponent(dataset)}`)
  if (!response.ok) throw new Error(`HDX package_show ${dataset} → HTTP ${response.status}`)
  const body = await response.json()
  if (!body.success) throw new Error(`HDX package_show failed for ${dataset}`)

  return body.result
}

/** The landing page of a dataset. */
export function landingUrl(dataset) {
  return `${HDX}/dataset/${dataset}`
}

/**
 * A resource's bytes, cached under `cacheDir` by file name (the source caches
 * are gitignored). A cached copy is reused only while its size equals the
 * size HDX reports, so a re-published file is downloaded again.
 */
export async function downloadResource(resource, cacheDir) {
  const name = decodeURIComponent(new URL(resource.url).pathname.split('/').pop())
  const path = join(cacheDir, name)
  if (existsSync(path)) {
    const cached = new Uint8Array(readFileSync(path))
    if (!resource.size || cached.length === resource.size) return { bytes: cached, name, path, sha256: sha256(cached) }
  }
  const response = await fetch(resource.url)
  if (!response.ok) throw new Error(`GET ${resource.url} → HTTP ${response.status}`)
  const bytes = new Uint8Array(await response.arrayBuffer())
  mkdirSync(cacheDir, { recursive: true })
  writeFileSync(path, bytes)

  return { bytes, name, path, sha256: sha256(bytes) }
}

export function sha256(bytes) {
  return createHash('sha256').update(bytes).digest('hex')
}

/** `2026-12-01T10:52:52.118030` → `2026-12-01`. */
export function dateOf(timestamp) {
  return typeof timestamp === 'string' ? timestamp.slice(0, 10) : null
}

/** Today's date (UTC) as `YYYY-MM-DD`. */
export function today() {
  return new Date().toISOString().slice(0, 10)
}

/** Writes JSON with two-space indentation and a final newline. */
export function writeJson(path, value) {
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`)
}
