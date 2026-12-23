import { describe, expect, it } from 'vitest';
import { SYSTEM_THEME, THEME_REGISTRY } from '@/Lib/theme';
import { appCss, contrastRatio, hslToRgb, themeTokens, type Rgb } from '@/Lib/themeTokens.testing';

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

function extractCelestial(selector: string): Record<string, string> {
  const found: Record<string, string> = {};
  for (const match of appCss.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (match[1].trim() !== selector) continue;
    for (const decl of match[2].matchAll(/(--sz-celestial-[\w-]+)\s*:\s*([^;]+);/g)) {
      found[decl[1]] = decl[2].trim();
    }
  }
  return found;
}

const LIGHT_CELESTIAL = extractCelestial(':root');
const DARK_CELESTIAL = extractCelestial('[data-scheme="dark"]');

function resolveExpr(expr: string, tokens: Record<string, string>): Rgb {
  const colour = (raw: string): Rgb => {
    const m = raw.trim().match(/^hsl\(var\((--[\w-]+)\)\)$/);
    if (!m) throw new Error(`unexpected token expr: ${raw}`);
    const val = tokens[m[1]];
    if (!val) throw new Error(`missing token ${m[1]}`);
    return hslToRgb(val);
  };
  const mix = expr.match(
    /^color-mix\(in oklab,\s*(hsl\(var\(--[\w-]+\)\))\s+([\d.]+)%,\s*(hsl\(var\(--[\w-]+\)\))(?:\s+[\d.]+%)?\)$/,
  );
  if (mix) {
    const share = Number(mix[2]) / 100;
    const a = rgbToOklab(colour(mix[1]));
    const b = rgbToOklab(colour(mix[3]));
    return oklabToRgb(a.map((v, i) => v * share + b[i] * (1 - share)) as Rgb);
  }
  return colour(expr);
}

const THEMES = THEME_REGISTRY.filter((t) => t.id !== SYSTEM_THEME);

describe('celestial observatory palette across all 14 themes', () => {
  it.each(THEMES.map((t) => [t.id, t.isDark] as const))(
    '%s: sunlit Moon stands out from aperture sky and day/night rings stand out from card',
    (id, isDark) => {
      const tokens = themeTokens(id, isDark);
      const celestial = { ...LIGHT_CELESTIAL, ...(isDark ? DARK_CELESTIAL : {}) };

      const skyDeep = resolveExpr(celestial['--sz-celestial-sky-deep'], tokens);
      const lunarLit = resolveExpr(celestial['--sz-celestial-lunar-lit'], tokens);
      const dayRing = resolveExpr(celestial['--sz-celestial-day'], tokens);
      const nightRing = resolveExpr(celestial['--sz-celestial-night'], tokens);
      const card = hslToRgb(tokens['--card']);

      // Sunlit Moon vs. rendered LunarPhaseDial backing sky must be crisp (>= 7:1)
      expect(contrastRatio(lunarLit, skyDeep), `${id} lunarLit vs sky-deep`).toBeGreaterThanOrEqual(7);
      // Day and night rings vs. card must meet WCAG 1.4.11 graphical contrast (>= 3:1)
      expect(contrastRatio(dayRing, card), `${id} day ring vs card`).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(nightRing, card), `${id} night ring vs card`).toBeGreaterThanOrEqual(3);
    },
  );
});
