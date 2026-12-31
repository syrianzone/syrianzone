// The bars have fixed colours, so one look at each is enough: every number can
// be read on its bar, no bar looks like the next one or like an empty place,
// and the longest numbers stay inside.
import { describe, expect, it } from 'vitest';
import { contrastRatio, hslToRgb, type Rgb } from '@/Lib/themeTokens.testing';
import { IVORY, SOAPS, digitSize, soapOf } from './palette2048';

/** An empty place in the tray, `.sz-soap__bed` in soap.css. */
const BED: Rgb = [0x3b / 255, 0x24 / 255, 0x10 / 255];

const distance = (a: Rgb, b: Rgb): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

const RAMP = [...Object.keys(SOAPS).map(Number), 4096];

describe('the bars of 2048', () => {
  it('has a colour of its own for every bar up to 2048', () => {
    expect(RAMP).toEqual([2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048, 4096]);
  });

  it('keeps every number readable', () => {
    for (const value of RAMP) {
      const { bar, ink } = soapOf(value);
      expect(contrastRatio(hslToRgb(bar), hslToRgb(ink)), String(value)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('steps every bar visibly away from the next one', () => {
    for (const [i, value] of RAMP.slice(0, -1).entries()) {
      const step = distance(hslToRgb(soapOf(value).bar), hslToRgb(soapOf(RAMP[i + 1]).bar));
      expect(step, `${value} and ${RAMP[i + 1]}`).toBeGreaterThan(0.15);
    }
  });

  it('stands every bar off an empty place', () => {
    for (const value of RAMP) expect(distance(hslToRgb(soapOf(value).bar), BED), String(value)).toBeGreaterThan(0.15);
  });

  it('is ivory past 2048, however far the game goes', () => {
    expect(soapOf(4096)).toBe(IVORY);
    expect(soapOf(131072)).toBe(IVORY);
  });

  it('keeps long numbers inside the bar', () => {
    // A bar is 21.55 hundredths of the tray, and a heavy figure about 0.62em wide.
    for (const value of [2, 64, 512, 2048, 16384, 131072]) {
      expect(String(value).length * 0.62 * digitSize(value), String(value)).toBeLessThan(18);
    }
  });
});
