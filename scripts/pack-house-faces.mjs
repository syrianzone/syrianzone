// Packs the members' small photos into one file, so /house asks for them once
// instead of once per member.
//
//   node scripts/pack-house-faces.mjs   -> writes resources/data/house-faces.bin
//
// The file is the WebP files one after another, in the order of
// `resources/data/house-portraits.json`; each says in its first bytes how long
// it is (`unpack()` in Pages/House/portraits.ts). Run it after a photo changes.

import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const DATA = join(ROOT, 'resources', 'data')

const photos = Object.values(JSON.parse(readFileSync(join(DATA, 'house-portraits.json'), 'utf8')))
writeFileSync(join(DATA, 'house-faces.bin'), Buffer.concat(photos.map(({ file }) => readFileSync(join(ROOT, 'public', 'images', 'house', `${file}-s.webp`)))))
console.log(`${photos.length} photos`)
