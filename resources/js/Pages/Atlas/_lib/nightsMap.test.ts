import { describe, expect, it } from 'vitest';
import { contrastRatio, declarations, luminance, type Rgb } from '@/Lib/themeTokens.testing';
import manifest from '../../../../data/atlas-nights.json';
import { ATLAS_MAP } from './geometry';
import { NIGHTS_RAMP_TOKENS, readNightsRamp } from './nights';
import { fitNightsMap, NIGHTS_FULL_FRAME, NIGHTS_NATIONAL_CROP, nightsFocusCrop, nightsLocators, nightsNationalCrop } from './nightsMap';

describe('Atlas Nights framing', () => {
  it('fills a square phone pane and leaves clearance on every side, including in landscape', () => {
    const { left, right, top, bottom } = ATLAS_MAP.outlineBounds;
    for (const [width, height] of [[272, 272], [342, 342], [720, 160]]) {
      const fit = fitNightsMap(NIGHTS_NATIONAL_CROP, width, height);
      const northwest = fit.toViewport(left, top);
      const southeast = fit.toViewport(right, bottom);
      expect(Math.min(northwest.x, northwest.y, width - southeast.x, height - southeast.y)).toBeGreaterThanOrEqual(8);
      if (width === height) expect((southeast.x - northwest.x) / width).toBeGreaterThanOrEqual(0.8);
      else expect(fit.viewport.h).toBeCloseTo(height);
    }
    expect(nightsNationalCrop({ left: 10, right, top, bottom })).toEqual(NIGHTS_FULL_FRAME);
  });

  it('round-trips the same grid cell across fit and focus', () => {
    const { cols, rows } = manifest.grid;
    const cell = { col: 108, row: 57 };
    const x = (cell.col + 0.5) * ATLAS_MAP.width / cols;
    const y = (cell.row + 0.5) * ATLAS_MAP.height / rows;
    for (const gov of [undefined, 'aleppo']) {
      const focus = nightsFocusCrop(NIGHTS_NATIONAL_CROP, gov);
      for (const [width, height] of [[272, 272], [730, 420], [720, 160]]) {
        const fit = fitNightsMap(focus, width, height);
        const point = fit.toViewport(x, y);
        const hit = fit.toDrawing(point.x, point.y);
        expect(Math.floor(hit.x / ATLAS_MAP.width * cols)).toBe(cell.col);
        expect(Math.floor(hit.y / ATLAS_MAP.height * rows)).toBe(cell.row);
      }
    }
  });

  it('prioritizes readable locators and places them clear of the reveal grip', () => {
    const measure = (name: string) => name.length * 7;
    const desktop = fitNightsMap(NIGHTS_NATIONAL_CROP, 710, 420);
    const phone = fitNightsMap(NIGHTS_NATIONAL_CROP, 272, 250);
    expect(nightsLocators(desktop, 13, measure, { limit: 6 })).toHaveLength(6);
    expect(nightsLocators(phone, 13, measure, { limit: 3 })).toHaveLength(3);

    const divider = 0.55;
    const { x, y, w, h } = phone.viewport;
    const grip = { x: x + divider * w - 22, y: y + h / 2 - 22, w: 44, h: 44 };
    const boxes = nightsLocators(phone, 19.5, measure, { limit: 3, divider }).map(({ box }) => box);
    expect(boxes.length).toBeGreaterThan(0);
    const placed = [grip];
    for (const box of boxes) {
      expect(box.x).toBeGreaterThanOrEqual(x + 4);
      expect(box.x + box.w).toBeLessThanOrEqual(x + w - 4);
      expect(box.y).toBeGreaterThanOrEqual(y + 4);
      expect(box.y + box.h).toBeLessThanOrEqual(y + h - 4);
      for (const other of placed) {
        expect(box.x >= other.x + other.w || other.x >= box.x + box.w ||
          box.y >= other.y + other.h || other.y >= box.y + box.h).toBe(true);
      }
      placed.push(box);
    }
  });
});

it('keeps the shipped ramp increasing in luminance and the paired ticks legible', () => {
  const tokens = declarations(['.sz-nights-stage']);
  const ramp = readNightsRamp({ getPropertyValue: (key: string) => tokens[key] } as CSSStyleDeclaration)!;
  const pixels = Array.from({ length: 256 }, (_, i) =>
    [...ramp.subarray(i * 4, i * 4 + 3)].map((channel) => channel / 255) as Rgb);
  const luminances = pixels.map(luminance);
  for (let i = 1; i < luminances.length; i += 1) expect(luminances[i]).toBeGreaterThanOrEqual(luminances[i - 1]);
  const stops = NIGHTS_RAMP_TOKENS.map((_, i) => luminance(pixels[Math.round(i / 6 * 255)]));
  for (let i = 1; i < stops.length; i += 1) expect(stops[i]).toBeGreaterThan(stops[i - 1]);
  for (const rgb of pixels) {
    expect(Math.max(contrastRatio(tokens['--nights-ink'], rgb), contrastRatio(tokens['--nights-bg'], rgb))).toBeGreaterThan(3);
  }
});
