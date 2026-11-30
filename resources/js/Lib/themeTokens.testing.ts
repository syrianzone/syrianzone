// Test-only reader of the theme tokens in resources/css/app.css, shared by the
// tests that check colour contrast against all 14 themes (Lib/theme.test.ts and
// any feature that builds colours out of tokens, such as the 2048 tile ramp).
// It runs under Node, so it parses the stylesheet instead of asking a browser.
import { readFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';

export type Rgb = [number, number, number];

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');

/** app.css with its comments stripped, so commented-out tokens never count. */
export const appCss = read('../../css/app.css').replace(/\/\*[\s\S]*?\*\//g, '');

/** Declarations of the rule whose selector list is exactly `selectors`, later rules winning. */
export function declarations(selectors: string[]): Record<string, string> {
  const wanted = selectors.join(',');
  const found: Record<string, string> = {};
  for (const rule of appCss.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = rule[1].split(',').map((part) => part.trim()).join(',');
    if (selector !== wanted) continue;
    for (const declaration of rule[2].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
      found[declaration[1]] = declaration[2].trim();
    }
  }
  return found;
}

export const lightTokens = declarations([':root']);
export const darkTokens = declarations(['[data-scheme="dark"]']);

/** Every token a theme resolves to: the light root, the dark block, then its own. */
export function themeTokens(id: string, isDark: boolean): Record<string, string> {
  return {
    ...lightTokens,
    ...(isDark ? darkTokens : {}),
    ...declarations([`[data-theme="${id}"]`]),
  };
}

/** `105 15.2% 36.1%` -> `[r, g, b]` in `0..1`. */
export function hslToRgb(value: string): Rgb {
  const match = value.match(/^([\d.]+)\s+([\d.]+)%\s+([\d.]+)%$/);
  if (!match) throw new Error(`"${value}" is not an HSL triple`);
  const hue = Number(match[1]) / 30;
  const saturation = Number(match[2]) / 100;
  const lightness = Number(match[3]) / 100;
  const a = saturation * Math.min(lightness, 1 - lightness);
  const channel = (n: number) => {
    const k = (n + hue) % 12;
    const scale = Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return lightness - a * scale;
  };
  return [channel(0), channel(8), channel(4)];
}

/** `105 15.2% 36.1%` -> `#556a4e`; an independent conversion of the CSS token. */
export function hslToHex(value: string): string {
  const hex = (v: number) => Math.round(v * 255).toString(16).padStart(2, '0');
  return `#${hslToRgb(value).map(hex).join('')}`;
}

/** `color-mix(in srgb, a p%, b)`: a straight blend of the gamma-encoded channels. */
export function mixRgb(a: Rgb, b: Rgb, amountOfA: number): Rgb {
  return [0, 1, 2].map((i) => a[i] * amountOfA + b[i] * (1 - amountOfA)) as Rgb;
}

/** WCAG 2.1 relative luminance. */
export function luminance(rgb: Rgb): number {
  const [r, g, b] = rgb.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG 2.1 contrast ratio between two colours, as HSL triple tokens or RGB. */
export function contrastRatio(a: string | Rgb, b: string | Rgb): number {
  const l1 = luminance(typeof a === 'string' ? hslToRgb(a) : a);
  const l2 = luminance(typeof b === 'string' ? hslToRgb(b) : b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}
