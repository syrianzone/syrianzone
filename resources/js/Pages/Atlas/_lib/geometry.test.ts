import { describe, expect, it } from 'vitest';
import { ATLAS_MAP, GOVERNORATE_SHAPES, focusTransform, pathCoordinates, project, readableLabelScale, sliceFit, unproject } from './geometry';

const { width, height, safe } = ATLAS_MAP;

/** Where a drawing point lands in the pane after the wrapper transform. */
function mapped(point: { x: number; y: number }, t: { x: number; y: number; k: number }, pane: { width: number; height: number }) {
  const fit = sliceFit(pane.width, pane.height);
  return {
    x: t.x + t.k * (point.x * fit.s + fit.dx),
    y: t.y + t.k * (point.y * fit.s + fit.dy),
  };
}

/** Where the safe area's centre lands from the slice mapping alone. */
function safeCentre(pane: { width: number; height: number }) {
  const fit = sliceFit(pane.width, pane.height);
  return {
    x: (safe.left + safe.right) / 2 * fit.s + fit.dx,
    y: (safe.top + safe.bottom) / 2 * fit.s + fit.dy,
  };
}

describe('the atlas slice fit', () => {
  it('is the identity when the pane is the viewBox', () => {
    expect(sliceFit(width, height)).toEqual({ s: 1, dx: 0, dy: 0 });
  });

  it('crops the overflowing axis and keeps the other flush', () => {
    const fit = sliceFit(390, 464);
    expect(fit.s).toBeCloseTo(Math.max(390 / width, 464 / height));
    expect(fit.dy).toBeCloseTo(0);
    expect(fit.dx).toBeLessThan(0);
  });

  it('falls back to viewBox units before the pane has been measured', () => {
    expect(sliceFit(0, 0)).toEqual({ s: 1, dx: 0, dy: 0 });
  });
});

describe('the atlas name floor', () => {
  it('grows a district name to a legible size on a phone focus', () => {
    const pane = { width: 390, height: 464 };
    const fit = sliceFit(pane.width, pane.height);
    const t = focusTransform(GOVERNORATE_SHAPES.get('aleppo')!.focus, safe, pane);
    // The generator stores a district name at `9 / focusZoom` drawing units.
    const stored = 9 / t.k;
    expect(stored * fit.s * t.k).toBeLessThan(9);

    const scale = readableLabelScale(9, stored, fit, t.k);
    expect(scale).toBeGreaterThan(1);
    expect(stored * scale * fit.s * t.k).toBeCloseTo(9, 6);
  });

  it('leaves a name alone when it already draws large enough, and before measurement', () => {
    expect(readableLabelScale(9, 10, { s: 2, dx: 0, dy: 0 }, 2)).toBe(1);
    expect(readableLabelScale(9, 1, { s: 0, dx: 0, dy: 0 }, 2)).toBe(1);
  });
});

describe('the atlas focus transform', () => {
  it('is the identity for the whole country', () => {
    expect(focusTransform(null)).toEqual({ x: 0, y: 0, k: 1 });
  });

  it('puts a focused governorate at the centre of the safe area on a phone pane', () => {
    const pane = { width: 390, height: 464 };
    for (const shape of GOVERNORATE_SHAPES.values()) {
      const t = focusTransform(shape.focus, safe, pane);
      const centre = mapped({ x: shape.focus.x + shape.focus.w / 2, y: shape.focus.y + shape.focus.h / 2 }, t, pane);
      const target = safeCentre(pane);
      expect(centre.x).toBeCloseTo(target.x, 6);
      expect(centre.y).toBeCloseTo(target.y, 6);
    }
  });

  it('puts a focused governorate at the centre of the safe area on a desktop pane', () => {
    const pane = { width: 900, height: 780 };
    const shape = GOVERNORATE_SHAPES.get('hasakah');
    expect(shape).toBeDefined();
    const t = focusTransform(shape!.focus, safe, pane);
    const centre = mapped({ x: shape!.focus.x + shape!.focus.w / 2, y: shape!.focus.y + shape!.focus.h / 2 }, t, pane);
    const target = safeCentre(pane);
    expect(centre.x).toBeCloseTo(target.x, 6);
    expect(centre.y).toBeCloseTo(target.y, 6);
  });

  it('keeps a focused governorate inside a short landscape pane', () => {
    // The slice crops the drawing’s height in a wide, short pane.
    const pane = { width: 844, height: 214.5 };
    for (const shape of GOVERNORATE_SHAPES.values()) {
      const t = focusTransform(shape.focus, safe, pane);
      for (const x of [shape.focus.x, shape.focus.x + shape.focus.w]) {
        for (const y of [shape.focus.y, shape.focus.y + shape.focus.h]) {
          const point = mapped({ x, y }, t, pane);
          expect(point.x, shape.id).toBeGreaterThanOrEqual(-0.01);
          expect(point.x, shape.id).toBeLessThanOrEqual(pane.width + 0.01);
          expect(point.y, shape.id).toBeGreaterThanOrEqual(-0.01);
          expect(point.y, shape.id).toBeLessThanOrEqual(pane.height + 0.01);
        }
      }
    }
  });
});

describe('the drawing back to the ground', () => {
  it('undoes the projection', () => {
    const { x, y } = project(36.67, 35.65);
    const [lon, lat] = unproject(x, y);
    expect(lon).toBeCloseTo(36.67);
    expect(lat).toBeCloseTo(35.65);
  });

  it('reads a path of relative steps, packed numbers included', () => {
    const [line, second] = pathCoordinates('M10 20l-.9 .3 1-1.4M5 5l1 0');
    expect(line.map(([lon, lat]) => project(lon, lat)).map(({ x, y }) => [x, y].map((value) => Number(value.toFixed(3))))).toEqual([[10, 20], [9.1, 20.3], [10.1, 18.9]]);
    expect(second).toHaveLength(2);
  });
});
