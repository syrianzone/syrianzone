import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ALL_CLASS_IDS, VEGETATION } from '@/Domain/atlas/vegetation/data';
import { project, unproject } from '../../_lib/geometry';

export interface PixelInspection {
  classId: number;
  govId: string;
  lat: number;
  lon: number;
}

export interface RasterBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const num = Number.parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

const [LON_MIN, LAT_MIN, LON_MAX, LAT_MAX] = VEGETATION.landCover.bounds;
const [GRID_W, GRID_H] = VEGETATION.landCover.gridSize;

const TOP_LEFT = project(LON_MIN, LAT_MAX);
const BOTTOM_RIGHT = project(LON_MAX, LAT_MIN);

/** Projected FAO 2024 raster bounding box inside the 1000×831 Atlas drawing. */
export const LANDCOVER_RASTER_BOX: RasterBox = {
  x: TOP_LEFT.x,
  y: TOP_LEFT.y,
  width: BOTTOM_RIGHT.x - TOP_LEFT.x,
  height: BOTTOM_RIGHT.y - TOP_LEFT.y,
};

const CLASS_RGB = new Map<number, [number, number, number]>(
  VEGETATION.landCover.classes.map((cls) => [cls.id, hexToRgb(cls.color)]),
);

let cachedGrid: Uint8Array | null = null;

/**
 * Loads the grayscale FAO 2024 class-ID grid once in the browser and renders a
 * filtered raster image whenever a subset of the 11 classes is active. When all
 * 11 classes are active (and during SSR), returns the static overview PNG with
 * zero re-encoding.
 */
export function useLandCoverRaster(enabled: boolean, activeClasses: ReadonlySet<number>) {
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>(() => (cachedGrid ? 'ready' : 'idle'));
  const [attempt, setAttempt] = useState(0);
  const [filteredUrl, setFilteredUrl] = useState<string | null>(null);
  const blobUrlRef = useRef<string | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!enabled) return;
    if (cachedGrid) {
      setStatus('ready');
      return;
    }

    let cancelled = false;
    setStatus('loading');

    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (cancelled) return;
      const offscreen = document.createElement('canvas');
      offscreen.width = GRID_W;
      offscreen.height = GRID_H;
      const ctx = offscreen.getContext('2d');
      if (!ctx) {
        setStatus('error');
        return;
      }
      ctx.drawImage(img, 0, 0, GRID_W, GRID_H);
      const raw = ctx.getImageData(0, 0, GRID_W, GRID_H).data;
      const ids = new Uint8Array(GRID_W * GRID_H);
      for (let i = 0; i < ids.length; i += 1) {
        ids[i] = raw[i * 4];
      }
      cachedGrid = ids;
      setStatus('ready');
    };
    img.onerror = () => {
      if (cancelled) return;
      setStatus('error');
    };
    img.src = attempt > 0 ? `${VEGETATION.landCover.gridUrl}?retry=${attempt}` : VEGETATION.landCover.gridUrl;

    return () => {
      cancelled = true;
    };
  }, [enabled, attempt]);

  const isAllActive = activeClasses.size === ALL_CLASS_IDS.length;

  useEffect(() => {
    const revoke = () => {
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
        blobUrlRef.current = null;
      }
    };

    if (!enabled || status !== 'ready' || !cachedGrid || isAllActive) {
      revoke();
      setFilteredUrl(null);
      return;
    }

    let cancelled = false;
    const canvas = canvasRef.current ?? document.createElement('canvas');
    canvas.width = GRID_W;
    canvas.height = GRID_H;
    canvasRef.current = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const imageData = ctx.createImageData(GRID_W, GRID_H);
    const out = imageData.data;
    const ids = cachedGrid;

    for (let i = 0; i < ids.length; i += 1) {
      const c = ids[i];
      if (c === 0 || !activeClasses.has(c)) continue;
      const rgb = CLASS_RGB.get(c);
      if (!rgb) continue;
      const idx = i * 4;
      out[idx] = rgb[0];
      out[idx + 1] = rgb[1];
      out[idx + 2] = rgb[2];
      out[idx + 3] = 235;
    }
    ctx.putImageData(imageData, 0, 0);

    canvas.toBlob((blob) => {
      if (cancelled || !blob) return;
      const nextUrl = URL.createObjectURL(blob);
      revoke();
      blobUrlRef.current = nextUrl;
      setFilteredUrl(nextUrl);
    }, 'image/png');

    return () => {
      cancelled = true;
    };
  }, [enabled, status, activeClasses, isAllActive]);

  useEffect(
    () => () => {
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
        blobUrlRef.current = null;
      }
    },
    [],
  );

  const inspectPoint = useCallback((svgX: number, svgY: number, govId: string): PixelInspection | null => {
    if (!cachedGrid) return null;
    const [lon, lat] = unproject(svgX, svgY);
    if (lon < LON_MIN || lon > LON_MAX || lat < LAT_MIN || lat > LAT_MAX) return null;
    const px = Math.floor(((lon - LON_MIN) / (LON_MAX - LON_MIN)) * GRID_W);
    const py = Math.floor(((LAT_MAX - lat) / (LAT_MAX - LAT_MIN)) * GRID_H);
    if (px < 0 || px >= GRID_W || py < 0 || py >= GRID_H) return null;
    const classId = cachedGrid[py * GRID_W + px];
    if (classId <= 0) return null;
    return { classId, govId, lat, lon };
  }, []);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const href = useMemo(
    () => (isAllActive ? VEGETATION.landCover.imageUrl : (filteredUrl ?? VEGETATION.landCover.imageUrl)),
    [isAllActive, filteredUrl],
  );

  return { status, ready: status === 'ready', retry, href, inspectPoint };
}
