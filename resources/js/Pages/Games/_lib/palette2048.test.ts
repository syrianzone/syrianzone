// The tile ramp is made of theme tokens, so its readability depends on the
// theme. This replays the CSS blends for every tile in every concrete theme —
// the board depth read straight from 2048/styles.css, the ramp from
// palette2048.ts — and holds three lines: the digit is readable (WCAG large
// text, 3:1: tile digits are big and heavy), the smallest tile stands off an
// empty slot, and the low tiles step visibly apart.
import { readFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SYSTEM_THEME, THEME_REGISTRY } from '@/Lib/theme';
import { contrastRatio, hslToRgb, mixRgb, themeTokens, type Rgb } from '@/Lib/themeTokens.testing';
import { BEYOND_TONE, TILE_TONES, digitSize, type TileTone } from './palette2048';

const THEMES = THEME_REGISTRY.filter((theme) => theme.id !== SYSTEM_THEME);

const css = readFileSync(fileURLToPath(new URL('../2048/styles.css', import.meta.url)), 'utf8').replace(
  /\/\*[\s\S]*?\*\//g,
  '',
);

/** The board's depth variables declared by the rule with exactly this selector. */
function boardVars(selector: string): Record<string, string> {
  const rule = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find(([, sel]) => sel.trim() === selector);
  if (!rule) throw new Error(`no "${selector}" rule in 2048/styles.css`);
  return Object.fromEntries([...rule[2].matchAll(/(--sz-2048-(?:frame|slot|surface))\s*:\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

const LIGHT = boardVars('.sz-2048-board');
const DARK = { ...LIGHT, ...boardVars('[data-scheme="dark"] .sz-2048-board') };

/** Resolves `hsl(var(--x))` or `color-mix(in srgb, hsl(var(--x)) N%, hsl(var(--y)))`. */
function resolveCss(value: string, tokens: Record<string, string>): Rgb {
  const solid = value.match(/^hsl\(var\((--[\w-]+)\)\)$/);
  if (solid) return hslToRgb(tokens[solid[1]]);
  const mix = value.match(/^color-mix\(in srgb, hsl\(var\((--[\w-]+)\)\) ([\d.]+)%, hsl\(var\((--[\w-]+)\)\)\)$/);
  if (!mix) throw new Error(`cannot resolve "${value}"`);
  return mixRgb(hslToRgb(tokens[mix[1]]), hslToRgb(tokens[mix[3]]), Number(mix[2]) / 100);
}

function board(theme: (typeof THEMES)[number]) {
  const tokens = themeTokens(theme.id, theme.isDark);
  const vars = theme.isDark ? DARK : LIGHT;
  const surface = resolveCss(vars['--sz-2048-surface'], tokens);
  return {
    slot: resolveCss(vars['--sz-2048-slot'], tokens),
    frame: resolveCss(vars['--sz-2048-frame'], tokens),
    tile(tone: TileTone): { fill: Rgb; ink: Rgb } {
      return {
        fill: mixRgb(hslToRgb(tokens[`--${tone.fill}`]), surface, tone.amount / 100),
        ink: hslToRgb(tokens[`--${tone.ink}`]),
      };
    },
  };
}

const ramp: Array<[number, TileTone]> = [
  ...Object.entries(TILE_TONES).map(([value, tone]): [number, TileTone] => [Number(value), tone]),
  [4096, BEYOND_TONE],
];

const distance = (a: Rgb, b: Rgb) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

describe('2048 tile palette', () => {
  it('keeps every digit readable in all 14 themes', () => {
    expect(THEMES).toHaveLength(14);
    for (const theme of THEMES) {
      const b = board(theme);
      for (const [value, tone] of ramp) {
        const { fill, ink } = b.tile(tone);
        expect(contrastRatio(fill, ink), `${theme.id}: ${value}`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('raises the smallest tile off an empty slot, and the slot off the frame', () => {
    for (const theme of THEMES) {
      const b = board(theme);
      expect(distance(b.tile(TILE_TONES[2]).fill, b.slot), `${theme.id}: tile vs slot`).toBeGreaterThan(0.06);
      expect(distance(b.slot, b.frame), `${theme.id}: slot vs frame`).toBeGreaterThan(0.03);
    }
  });

  it('steps the low tiles visibly apart', () => {
    for (const theme of THEMES) {
      const b = board(theme);
      for (const [low, high] of [[2, 4], [4, 8], [8, 16]] as const) {
        const d = distance(b.tile(TILE_TONES[low]).fill, b.tile(TILE_TONES[high]).fill);
        expect(d, `${theme.id}: ${low} vs ${high}`).toBeGreaterThan(0.08);
      }
    }
  });

  it('shrinks long numbers so they fit in a tile', () => {
    // A tile is about 21% of the board; a heavy Latin digit is roughly 0.62em
    // wide. The number must leave a margin on both sides.
    for (const value of [2, 64, 512, 2048, 16384, 131072]) {
      const width = String(value).length * 0.62 * digitSize(value);
      expect(width, String(value)).toBeLessThan(18);
    }
  });
});
