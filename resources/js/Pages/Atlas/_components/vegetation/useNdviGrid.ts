import { useCallback, useEffect, useState } from 'react';
import { unzlibSync } from 'fflate';
import {
  NDVI_FRAMES,
  NDVI_MANIFEST,
  decodeNdviCode,
  deltaNdviColorRgb,
  ndviColorRgb,
} from '@/Domain/atlas/vegetation/ndvi';
import { unproject } from '../../_lib/geometry';

export interface NdviInspection {
  govId: string;
  lat: number;
  lon: number;
  ndvi: number | null;
  beforeNdvi?: number | null;
  delta?: number | null;
}

const { width: GRID_W, height: GRID_H, bounds, codes: MAX_CODE } = NDVI_MANIFEST.grid;
const [LON_MIN, LAT_MIN, LON_MAX, LAT_MAX] = bounds;
const FRAME_SIZE = GRID_W * GRID_H;

// Precomputed 256-entry RGB lookup table for instant frame rendering.
const NDVI_LUT: Uint8Array = (() => {
  const lut = new Uint8Array(256 * 4);
  for (let code = 1; code <= MAX_CODE; code += 1) {
    const val = decodeNdviCode(code);
    if (val === null) continue;
    const [r, g, b] = ndviColorRgb(val);
    lut[code * 4] = r;
    lut[code * 4 + 1] = g;
    lut[code * 4 + 2] = b;
    lut[code * 4 + 3] = 255;
  }
  return lut;
})();

let cachedBytes: Uint8Array | null = null;
const frameUrlCache = new Map<number, string>();
const deltaUrlCache = new Map<string, string>();
let sharedCanvas: HTMLCanvasElement | null = null;

function getCanvas(): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  if (!sharedCanvas) {
    sharedCanvas = document.createElement('canvas');
    sharedCanvas.width = GRID_W;
    sharedCanvas.height = GRID_H;
  }
  return sharedCanvas;
}

function renderFrameDataUrl(frameIdx: number): string | null {
  if (!cachedBytes || frameIdx < 0 || frameIdx >= NDVI_FRAMES.length) return null;
  const cached = frameUrlCache.get(frameIdx);
  if (cached) return cached;

  const canvas = getCanvas();
  const ctx = canvas?.getContext('2d');
  if (!canvas || !ctx) return null;

  const offset = frameIdx * FRAME_SIZE;
  const img = ctx.createImageData(GRID_W, GRID_H);
  const out = img.data;
  for (let i = 0; i < FRAME_SIZE; i += 1) {
    const code = cachedBytes[offset + i];
    if (code === 0 || code > MAX_CODE) continue;
    const src = code * 4;
    const dst = i * 4;
    out[dst] = NDVI_LUT[src];
    out[dst + 1] = NDVI_LUT[src + 1];
    out[dst + 2] = NDVI_LUT[src + 2];
    out[dst + 3] = NDVI_LUT[src + 3];
  }
  ctx.putImageData(img, 0, 0);
  const url = canvas.toDataURL('image/png');
  frameUrlCache.set(frameIdx, url);
  return url;
}

function renderDeltaDataUrl(beforeIdx: number, afterIdx: number): string | null {
  if (!cachedBytes || beforeIdx < 0 || afterIdx < 0) return null;
  const key = `${beforeIdx}:${afterIdx}`;
  const cached = deltaUrlCache.get(key);
  if (cached) return cached;

  const canvas = getCanvas();
  const ctx = canvas?.getContext('2d');
  if (!canvas || !ctx) return null;

  const offA = beforeIdx * FRAME_SIZE;
  const offB = afterIdx * FRAME_SIZE;
  const img = ctx.createImageData(GRID_W, GRID_H);
  const out = img.data;

  for (let i = 0; i < FRAME_SIZE; i += 1) {
    const ca = cachedBytes[offA + i];
    const cb = cachedBytes[offB + i];
    if (ca === 0 || cb === 0 || ca > MAX_CODE || cb > MAX_CODE) continue;
    const va = decodeNdviCode(ca);
    const vb = decodeNdviCode(cb);
    if (va === null || vb === null) continue;
    const [r, g, b] = deltaNdviColorRgb(vb - va);
    const dst = i * 4;
    out[dst] = r;
    out[dst + 1] = g;
    out[dst + 2] = b;
    out[dst + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const url = canvas.toDataURL('image/png');
  if (deltaUrlCache.size > 24) {
    const firstKey = deltaUrlCache.keys().next().value;
    if (firstKey !== undefined) deltaUrlCache.delete(firstKey);
  }
  deltaUrlCache.set(key, url);
  return url;
}

/**
 * Lazily fetches and decompresses the packed NASA MODIS NDVI grid on demand.
 * Once loaded, renders single frames and before/after delta maps synchronously
 * with in-memory PNG caching for flicker-free playback and swiping.
 */
export function useNdviGrid(enabled: boolean) {
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>(() =>
    cachedBytes ? 'ready' : 'idle',
  );
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    if (cachedBytes) {
      setStatus('ready');
      return;
    }

    const controller = new AbortController();
    setStatus('loading');

    const url = attempt > 0 ? `${NDVI_MANIFEST.grid.url}?retry=${attempt}` : NDVI_MANIFEST.grid.url;
    fetch(url, { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .then((buf) => {
        const inflated = unzlibSync(new Uint8Array(buf));
        if (inflated.length !== NDVI_FRAMES.length * FRAME_SIZE) {
          throw new Error('Unexpected NDVI grid byte length');
        }
        cachedBytes = inflated;
        setStatus('ready');
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setStatus('error');
      });

    return () => controller.abort();
  }, [enabled, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  const getFrameHref = useCallback(
    (frameIdx: number) => (status === 'ready' ? renderFrameDataUrl(frameIdx) : null),
    [status],
  );

  const getDeltaHref = useCallback(
    (beforeIdx: number, afterIdx: number) =>
      status === 'ready' ? renderDeltaDataUrl(beforeIdx, afterIdx) : null,
    [status],
  );

  const inspectPoint = useCallback(
    (svgX: number, svgY: number, govId: string, afterIdx: number, beforeIdx?: number): NdviInspection | null => {
      if (!cachedBytes) return null;
      const [lon, lat] = unproject(svgX, svgY);
      if (lon < LON_MIN || lon > LON_MAX || lat < LAT_MIN || lat > LAT_MAX) return null;
      const px = Math.floor(((lon - LON_MIN) / (LON_MAX - LON_MIN)) * GRID_W);
      const py = Math.floor(((LAT_MAX - lat) / (LAT_MAX - LAT_MIN)) * GRID_H);
      if (px < 0 || px >= GRID_W || py < 0 || py >= GRID_H) return null;

      const cell = py * GRID_W + px;
      const afterCode = cachedBytes[afterIdx * FRAME_SIZE + cell];
      // A clicked map shape can include boundary cells outside the raster mask.
      const ndvi = decodeNdviCode(afterCode);

      if (beforeIdx !== undefined) {
        const beforeCode = cachedBytes[beforeIdx * FRAME_SIZE + cell];
        const beforeNdvi = decodeNdviCode(beforeCode);
        const delta = ndvi !== null && beforeNdvi !== null ? ndvi - beforeNdvi : null;
        return { govId, lat, lon, ndvi, beforeNdvi, delta };
      }

      return { govId, lat, lon, ndvi };
    },
    [],
  );

  return { status, ready: status === 'ready', retry, getFrameHref, getDeltaHref, inspectPoint };
}
