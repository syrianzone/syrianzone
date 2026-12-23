// The night-lights stage keeps its own fixed dark tokens (`.sz-nights-stage` in
// app.css) because the ramp must read the same for every reader theme. These
// checks keep that vocabulary legible after a token edit:
//   - the brightness ramp climbs monotonically in OKLab lightness, so brighter
//     values never jump back down;
//   - the "uncertain" class (a dotted neutral) cannot be mistaken for the mid
//     ramp stop, which was the bug that started this test;
//   - categorical change classes are pairwise distinct and stand out from land.
import { describe, expect, it } from 'vitest';
import { declarations, hslToRgb, luminance, type Rgb } from '@/Lib/themeTokens.testing';

const TOKENS = declarations(['.sz-nights-stage']);
const RAMP = ['--nights-ramp-0', '--nights-ramp-1', '--nights-ramp-2', '--nights-ramp-3', '--nights-ramp-4', '--nights-ramp-5', '--nights-ramp-6'] as const;
const CHANGE = ['--nights-aonly', '--nights-bonly', '--nights-both'] as const;
const RECURRENCE = ['--nights-zero', '--nights-rare', '--nights-occasional', '--nights-frequent', '--nights-all'] as const;

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

function oklab(rgb: Rgb): Rgb {
  const [r, g, b] = rgb.map(toLinear);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

function colour(token: string): Rgb {
  const value = TOKENS[token];
  if (!value) throw new Error(`${token} is not declared on .sz-nights-stage`);
  return hslToRgb(value);
}

function deltaE(a: Rgb, b: Rgb) {
  return Math.hypot(...oklab(a).map((value, index) => value - oklab(b)[index]));
}

function contrast(a: Rgb, b: Rgb) {
  const l1 = luminance(a);
  const l2 = luminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

/** About 0.02 is a just-noticeable OKLab difference; 0.06 leaves room for textured cells. */
const SEPARATION = 0.06;

describe('the night-lights stage palette', () => {
  it('declares every ramp and categorical token', () => {
    for (const token of [...RAMP, ...CHANGE, ...RECURRENCE, '--nights-uncertain', '--nights-land']) {
      expect(TOKENS[token], token).toBeDefined();
    }
  });

  it('climbs monotonically in OKLab lightness along the ramp', () => {
    const lightness = RAMP.map((token) => oklab(colour(token))[0]);
    for (let index = 1; index < lightness.length; index += 1) {
      expect(lightness[index], `${RAMP[index - 1]} → ${RAMP[index]}`).toBeGreaterThan(lightness[index - 1]);
    }
  });

  it('keeps neighbouring ramp stops apart', () => {
    for (let index = 1; index < RAMP.length; index += 1) {
      expect(deltaE(colour(RAMP[index - 1]), colour(RAMP[index])), `${RAMP[index - 1]} → ${RAMP[index]}`).toBeGreaterThanOrEqual(0.07);
    }
  });

  it('cannot confuse the uncertain class with a ramp colour', () => {
    const uncertain = colour('--nights-uncertain');
    for (const token of RAMP) {
      expect(deltaE(uncertain, colour(token)), `uncertain vs ${token}`).toBeGreaterThanOrEqual(SEPARATION);
    }
  });

  it('keeps the change classes distinct from each other and from uncertain', () => {
    const classes = ['--nights-uncertain', ...CHANGE] as const;
    for (let i = 0; i < classes.length; i += 1) {
      for (let j = i + 1; j < classes.length; j += 1) {
        expect(deltaE(colour(classes[i]), colour(classes[j])), `${classes[i]} vs ${classes[j]}`).toBeGreaterThanOrEqual(SEPARATION);
      }
    }
  });

  it('shows every categorical class on land at 3:1 or better', () => {
    const land = colour('--nights-land');
    for (const token of [...CHANGE, '--nights-uncertain', '--nights-frequent', '--nights-all'] as const) {
      expect(contrast(colour(token), land), token).toBeGreaterThanOrEqual(3);
    }
  });
});
