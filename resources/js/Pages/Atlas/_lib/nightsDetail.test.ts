import { zlibSync } from 'fflate';
import { describe, expect, it, vi } from 'vitest';
import overview from '../../../../data/atlas-nights.json';
import { ATLAS_MAP } from './geometry';
import {
  decodeNightsDetail, detailCodeAt, nightsDetailCamera, nightsDetailGeometry, nightsDetailZoomLimit, paintNightsDetail,
  type NightsDetailGrid, type NightsDetailMonth,
} from './nightsDetail';
import { fitNightsMap } from './nightsMap';

const step = 1 / 240;
const grid: NightsDetailGrid = {
  cols: 2, rows: 2, first_lon: 40 - step / 2, first_lat: 36 - step / 2,
  step_lon: step, step_lat: -step, order: 'north-west-row-major', mask: 'test', boundary_sha256: '',
};

async function encoded(raw: number[]) {
  const blob = new Uint8Array(zlibSync(Uint8Array.from(raw))).buffer;
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', blob));
  const month: NightsDetailMonth = {
    ym: '2026-01', asset: '', bytes: blob.byteLength, sources: [],
    sha256: Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join(''),
  };
  return { blob, month };
}

describe('native night lights', () => {
  it('distinguishes real zero, outside, missing and high radiance after decoding', async () => {
    const { blob, month } = await encoded([0, 255, 255, 254, 0b1101]);
    const plane = await decodeNightsDetail(blob, grid, month);
    expect(detailCodeAt(plane, 0, 0)).toBe(0);
    expect(detailCodeAt(plane, 1, 0)).toBeUndefined();
    expect(detailCodeAt(plane, 0, 1)).toBe(255);
    expect(detailCodeAt(plane, 1, 1)).toBe(254);
    expect(detailCodeAt(plane, 2, 0)).toBeUndefined();
  });

  it('paints missing samples as a hatch and leaves the exterior transparent', async () => {
    const { blob, month } = await encoded([0, 255, 255, 254, 0b1101]);
    const plane = await decodeNightsDetail(blob, grid, month);
    const { x, y, stepX, stepY } = nightsDetailGeometry(grid);
    const canvas = {
      width: 0, height: 0,
      getContext: () => ({
        createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
        putImageData: (image: ImageData) => { pixels = image.data; },
      }),
    };
    let pixels = new Uint8ClampedArray();
    vi.stubGlobal('window', { devicePixelRatio: 1 });
    vi.stubGlobal('getComputedStyle', () => ({ getPropertyValue: (key: string) => key.endsWith('-0') ? '220 60% 10%' : '40 90% 80%' }));
    try {
      paintNightsDetail(canvas as unknown as HTMLCanvasElement, plane, { x, y, w: stepX * 2, h: stepY * 2 }, 40, overview);
      const alpha = (col: number, row: number) => pixels[(row * canvas.width + col) * 4 + 3];
      expect(alpha(0, 0)).toBe(255);
      expect(alpha(canvas.width - 1, 0)).toBe(0);
      expect(alpha(canvas.width - 1, canvas.height - 1)).toBe(255);
      const hatch = Array.from({ length: 8 }, (_, col) => alpha(col, canvas.height - 1));
      expect(hatch).toContain(192);
      expect(hatch).toContain(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('rejects wrong hashes, truncated planes and oversized decoded planes', async () => {
    const { blob, month } = await encoded([0, 0, 0, 0, 15]);
    await expect(decodeNightsDetail(blob, grid, { ...month, sha256: '0'.repeat(64) })).rejects.toThrow('integrity');
    for (const data of [[0, 0], Array<number>(20).fill(0)]) {
      const bad = await encoded(data);
      await expect(decodeNightsDetail(bad.blob, grid, bad.month)).rejects.toThrow('decoded');
    }
  });

  it('registers pixel centres on both sides of 40°E in the same camera as the overlay', () => {
    const fine = nightsDetailGeometry(grid);
    const { kx, minLon, maxLat, scale } = ATLAS_MAP.projection;
    const seam = (40 - minLon) * kx * scale;
    const latitude = (maxLat - grid.first_lat) * scale;
    for (const box of [{ x: 0, y: 0, w: 1000, h: 831 }, { x: 500, y: 230, w: 120, h: 100 }]) {
      const fit = fitNightsMap(box, 375, 420);
      const source = fit.toViewport(fine.x + fine.stepX, fine.y + fine.stepY / 2);
      const landmark = fit.toViewport(seam, latitude);
      expect(source.x).toBeCloseTo(landmark.x, 8);
      expect(source.y).toBeCloseTo(landmark.y, 8);
    }
  });

  it('caps pixel enlargement and keeps panning inside the fitted overview', () => {
    const overview = { x: 20, y: 40, w: 800, h: 600 };
    const fit = fitNightsMap(overview, 360, 300);
    const limit = nightsDetailZoomLimit(grid, fit.scale);
    const fine = nightsDetailGeometry(grid);
    expect(Math.max(fine.stepX, fine.stepY) * fit.scale * limit).toBeCloseTo(4);
    expect(nightsDetailCamera(overview, 2, -500, 3000)).toEqual({ x: 20, y: 340, w: 400, h: 300 });
  });
});
