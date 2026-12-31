// The atlas's choropleth classes (`--atlas-*` in app.css) are colour-mixes of
// each theme's own tokens, so no theme sets them by hand. These tests resolve
// them in all 14 themes, the way a browser does on <html>, and check that a
// map coloured with them can be read (doc 06 § Colour):
//   - neighbouring classes of a ramp can be told apart;
//   - the strongest classes stand out from the card the map is drawn on
//     (WCAG 1.4.11, graphical objects, 3:1);
//   - the selected unit's outline (foreground, over a card halo) shows on every class.
import { describe, expect, it } from 'vitest';
import { SYSTEM_THEME, THEME_REGISTRY } from './theme';
import { appCss, contrastRatio, hslToRgb, themeTokens, type Rgb } from './themeTokens.testing';

/** The `--atlas-*` declarations of the `:root` rule that holds them. */
const ATLAS = (() => {
  const rule = [...appCss.matchAll(/:root\s*\{([^{}]*)\}/g)].map((m) => m[1]).find((body) => body.includes('--atlas-seq-1'));
  if (!rule) throw new Error('no :root rule declares --atlas-seq-1');
  return Object.fromEntries([...rule.matchAll(/(--atlas-[\w-]+)\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
})();

const SEQUENTIAL = ['--atlas-seq-1', '--atlas-seq-2', '--atlas-seq-3', '--atlas-seq-4', '--atlas-seq-5'];
const DIVERGING = ['--atlas-div-dry-2', '--atlas-div-dry-1', '--atlas-div-mid', '--atlas-div-wet-1', '--atlas-div-wet-2'];
const AQI = ['--atlas-aqi-1', '--atlas-aqi-2', '--atlas-aqi-3', '--atlas-aqi-4', '--atlas-aqi-5', '--atlas-aqi-6'];
const SPEED = ['--atlas-speed-1', '--atlas-speed-2', '--atlas-speed-3', '--atlas-speed-4', '--atlas-speed-5'];
const VEGETATION = ['--atlas-veg-1', '--atlas-veg-2', '--atlas-veg-3', '--atlas-veg-4', '--atlas-veg-5'];

// sRGB <-> OKLab (Björn Ottosson's matrices), for `color-mix(in oklab, …)`.
const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const toGamma = (c: number) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);

function rgbToOklab(rgb: Rgb): Rgb {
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

function oklabToRgb([L, a, b]: Rgb): Rgb {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const linear = [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
  return linear.map((c) => Math.min(1, Math.max(0, toGamma(c)))) as Rgb;
}

/** Distance in OKLab (ΔE_OK): about 0.02 is a just-noticeable difference. */
const deltaE = (a: Rgb, b: Rgb) => Math.hypot(...rgbToOklab(a).map((v, i) => v - rgbToOklab(b)[i]));

/** Resolves one `--atlas-*` value in a theme: `hsl(var(--x))` or `color-mix(in oklab, A p%, B)`. */
function resolve(value: string, tokens: Record<string, string>): Rgb {
  const token = (name: string): string => {
    if (name === '--atlas-hue') return tokens['--sz-maps'] ?? tokens['--info'];
    const found = tokens[name];
    if (!found) throw new Error(`${name} is not defined`);
    return found;
  };
  const colour = (expr: string): Rgb => {
    const match = expr.trim().match(/^hsl\(var\((--[\w-]+)\)\)$/);
    if (!match) throw new Error(`cannot resolve "${expr}"`);
    return hslToRgb(token(match[1]));
  };

  const mix = value.match(/^color-mix\(in oklab,\s*(hsl\(var\(--[\w-]+\)\))\s+([\d.]+)%,\s*(hsl\(var\(--[\w-]+\)\))\)$/);
  if (mix) {
    const share = Number(mix[2]) / 100;
    const a = rgbToOklab(colour(mix[1]));
    const b = rgbToOklab(colour(mix[3]));
    return oklabToRgb(a.map((v, i) => v * share + b[i] * (1 - share)) as Rgb);
  }
  return colour(value);
}

const THEMES = THEME_REGISTRY.filter((theme) => theme.id !== SYSTEM_THEME);

function palette(themeId: string, isDark: boolean) {
  const tokens = themeTokens(themeId, isDark);
  const of = (names: string[]) => names.map((name) => resolve(ATLAS[name], tokens));
  return {
    card: hslToRgb(tokens['--card']),
    foreground: hslToRgb(tokens['--foreground']),
    sequential: of(SEQUENTIAL),
    diverging: of(DIVERGING),
    aqi: of(AQI),
    speed: of(SPEED),
    vegetation: of(VEGETATION),
  };
}

describe('the atlas palette', () => {
  it('resolves in all 14 themes', () => {
    expect(THEMES).toHaveLength(14);
    for (const name of [...SEQUENTIAL, ...DIVERGING, ...AQI, ...SPEED, ...VEGETATION, '--atlas-none']) {
      expect(ATLAS[name], name).toBeDefined();
    }
  });

  it.each(THEMES.map((theme) => [theme.id, theme.isDark] as const))('%s: neighbouring classes can be told apart', (id, isDark) => {
    const { sequential, diverging, aqi, speed, vegetation } = palette(id, isDark);
    for (const [ramp, colours] of [['sequential', sequential], ['diverging', diverging], ['aqi', aqi], ['speed', speed], ['vegetation', vegetation]] as const) {
      for (let i = 1; i < colours.length; i++) {
        expect(deltaE(colours[i - 1], colours[i]), `${id} ${ramp} ${i - 1}→${i}`).toBeGreaterThanOrEqual(0.04);
      }
    }
  });

  it.each(THEMES.map((theme) => [theme.id, theme.isDark] as const))('%s: the strongest classes stand out from the card at 3:1', (id, isDark) => {
    const { card, sequential, diverging, aqi, speed, vegetation } = palette(id, isDark);
    expect(contrastRatio(sequential[4], card), `${id} seq-5`).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(aqi[5], card), `${id} aqi-6`).toBeGreaterThanOrEqual(3);
    // Both ends of the speed ramp are findings: very slow and fast.
    expect(contrastRatio(speed[0], card), `${id} speed-1`).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(speed[4], card), `${id} speed-5`).toBeGreaterThanOrEqual(3);
    // Both ends of the vegetation ramp are findings: severe decline and major improvement.
    expect(contrastRatio(vegetation[0], card), `${id} veg-1`).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(vegetation[4], card), `${id} veg-5`).toBeGreaterThanOrEqual(3);
    // The two ends of the diverging ramp are its strongest classes.
    expect(contrastRatio(diverging[0], card), `${id} diverging dry end`).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(diverging[4], card), `${id} diverging wet end`).toBeGreaterThanOrEqual(3);
  });

  it.each(THEMES.map((theme) => [theme.id, theme.isDark] as const))('%s: the selected outline shows on every class', (id, isDark) => {
    const { card, foreground, sequential, diverging, aqi, speed, vegetation } = palette(id, isDark);
    for (const [index, colour] of [...sequential, ...diverging, ...aqi, ...speed, ...vegetation].entries()) {
      // The outline is drawn in the foreground over a card halo: one of the two must carry it.
      expect(Math.max(contrastRatio(foreground, colour), contrastRatio(card, colour)), `${id} class ${index}`).toBeGreaterThanOrEqual(3);
    }
  });
});
