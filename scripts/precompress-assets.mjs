import { readdirSync, statSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { extname, join } from 'node:path';
import { promisify } from 'node:util';
import { brotliCompress, constants, gzip } from 'node:zlib';

const brotliAsync = promisify(brotliCompress);
const gzipAsync = promisify(gzip);

const ASSETS_DIR = 'public/build/assets';
const EXTENSIONS = new Set(['.js', '.css', '.svg']);
const MIN_BYTES = 1024;
// Quality 9 is ~5-10x faster than 11 with ~1% size difference, and running
// asynchronously spreads compression across all available CPU cores.
const BROTLI_QUALITY = 9;

const files = readdirSync(ASSETS_DIR)
    .filter((entry) => EXTENSIONS.has(extname(entry)))
    .map((entry) => join(ASSETS_DIR, entry))
    .filter((fullPath) => {
        const stat = statSync(fullPath);
        return stat.isFile() && stat.size >= MIN_BYTES;
    });

let count = 0;
let rawTotal = 0;
let gzTotal = 0;
let brTotal = 0;

const concurrency = Math.max(2, availableParallelism());
let cursor = 0;

async function worker() {
    while (cursor < files.length) {
        const fullPath = files[cursor++];
        const raw = await readFile(fullPath);
        const [br, gz] = await Promise.all([
            brotliAsync(raw, {
                params: {
                    [constants.BROTLI_PARAM_MODE]: constants.BROTLI_MODE_TEXT,
                    [constants.BROTLI_PARAM_QUALITY]: BROTLI_QUALITY,
                    [constants.BROTLI_PARAM_SIZE_HINT]: raw.length,
                },
            }),
            gzipAsync(raw, { level: 9 }),
        ]);

        const writes = [];
        if (br.length < raw.length) writes.push(writeFile(`${fullPath}.br`, br));
        if (gz.length < raw.length) writes.push(writeFile(`${fullPath}.gz`, gz));
        if (writes.length > 0) await Promise.all(writes);

        count += 1;
        rawTotal += raw.length;
        gzTotal += gz.length;
        brTotal += br.length;
    }
}

await Promise.all(Array.from({ length: Math.min(concurrency, files.length) }, worker));

const kb = (b) => `${(b / 1024).toFixed(1)} KB`;
console.log(
    `Precompressed ${count} assets: raw ${kb(rawTotal)} -> gzip ${kb(gzTotal)} -> brotli-${BROTLI_QUALITY} ${kb(brTotal)} (-${(((gzTotal - brTotal) / gzTotal) * 100).toFixed(1)}% vs gzip)`,
);
