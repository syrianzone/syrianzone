import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
// @ts-expect-error plain ES module, shared with the atlas fetch scripts
import { downloadResource } from './lib/hdx.mjs';

/**
 * The HDX download cache: a resource replaced at the same URL with a file of
 * the same size must be downloaded again, because its version changed.
 */

let dir: string;
let calls: { n: number };

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'atlas-hdx-'));
  calls = { n: 0 };
});

afterEach(() => {
  vi.unstubAllGlobals();
  rmSync(dir, { recursive: true, force: true });
});

function serve(body: string) {
  vi.stubGlobal('fetch', async () => {
    calls.n += 1;
    return new Response(body);
  });
}

const resource = (lastModified: string | null, size = 5) => ({
  url: 'https://data.humdata.org/dataset/example/rainfall.csv',
  size,
  last_modified: lastModified,
});

const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

describe('the HDX download cache', () => {
  it('re-downloads a resource whose version changed, even at the same byte size', async () => {
    serve('first');
    expect(text((await downloadResource(resource('2026-11-01T00:00:00'), dir)).bytes)).toBe('first');

    serve('later');
    expect(text((await downloadResource(resource('2026-12-01T00:00:00'), dir)).bytes)).toBe('later');
    expect(calls.n).toBe(2);
  });

  it('reuses the cached bytes while HDX reports the same version', async () => {
    serve('again');
    await downloadResource(resource('2026-12-01T00:00:00'), dir);
    expect(text((await downloadResource(resource('2026-12-01T00:00:00'), dir)).bytes)).toBe('again');
    expect(calls.n).toBe(1);
  });

  it('does not trust a cache without a version stamp', async () => {
    serve('stamp');
    await downloadResource(resource(null), dir);
    await downloadResource(resource(null), dir);
    expect(calls.n).toBe(2);
  });
});
