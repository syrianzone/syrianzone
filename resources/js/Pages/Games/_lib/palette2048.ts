// The 2048 tile ramp, built from the site's theme tokens so the board follows
// whichever of the 14 themes is active instead of painting a fixed beige grid
// over it. Each tile is a blend of one token into the tile surface; the blend
// is plain `color-mix(in srgb, …)` so palette2048.test.ts can redo the same
// arithmetic and check every tile's contrast in every theme.
//
// The board itself (frame, empty slots, the tile surface) is set per scheme in
// Pages/Games/2048/styles.css, because "raised" means lighter in both schemes
// and that needs a different blend in each.
//
// The ramp climbs in two ways at once, so neighbours stay easy to tell apart:
// the low tiles warm up from the neutral surface towards saffron (`--sz-node`,
// the gold of the site mark), the middle walks through the theme's own colours,
// and from 128 on every tile is solid saffron with a halo that grows until
// 2048. Past 2048 the tile inverts to the text colour.

/** A theme token, by its custom-property name without the leading `--`. */
export type ToneToken =
  | 'foreground'
  | 'background'
  | 'card'
  | 'primary'
  | 'primary-foreground'
  | 'destructive'
  | 'destructive-foreground'
  | 'sz-node'
  | 'sz-bowl';

export interface TileTone {
  /** The token blended into the tile surface (`--sz-2048-surface`). */
  fill: ToneToken;
  /** How much of `fill` is in the blend, 0..100. 100 is the token itself. */
  amount: number;
  /** The digit colour. */
  ink: ToneToken;
  /** Strength of the halo around the tile, 0..1 (0 = none). */
  glow: number;
}

export const TILE_TONES: Record<number, TileTone> = {
  2: { fill: 'foreground', amount: 0, ink: 'foreground', glow: 0 },
  4: { fill: 'sz-node', amount: 22, ink: 'foreground', glow: 0 },
  8: { fill: 'sz-node', amount: 45, ink: 'foreground', glow: 0 },
  16: { fill: 'sz-bowl', amount: 100, ink: 'card', glow: 0 },
  32: { fill: 'primary', amount: 100, ink: 'primary-foreground', glow: 0 },
  64: { fill: 'destructive', amount: 100, ink: 'destructive-foreground', glow: 0 },
  128: { fill: 'sz-node', amount: 100, ink: 'card', glow: 0.25 },
  256: { fill: 'sz-node', amount: 100, ink: 'card', glow: 0.4 },
  512: { fill: 'sz-node', amount: 100, ink: 'card', glow: 0.55 },
  1024: { fill: 'sz-node', amount: 100, ink: 'card', glow: 0.75 },
  2048: { fill: 'sz-node', amount: 100, ink: 'card', glow: 1 },
};

/** Anything past 2048: the text colour, so a 4096 reads as a trophy, not a repeat. */
export const BEYOND_TONE: TileTone = { fill: 'foreground', amount: 100, ink: 'background', glow: 0.6 };

export function tileTone(value: number): TileTone {
  return TILE_TONES[value] ?? BEYOND_TONE;
}

const token = (name: ToneToken) => `hsl(var(--${name}))`;

/**
 * The CSS for one tile, as custom properties the stylesheet paints from. Values
 * are a small closed set, so the objects are built once and shared.
 */
const STYLE_CACHE = new Map<number, Record<string, string>>();

export function tileStyle(value: number): Record<string, string> {
  const cached = STYLE_CACHE.get(value);
  if (cached) return cached;
  const tone = tileTone(value);
  const fill =
    tone.amount >= 100
      ? token(tone.fill)
      : tone.amount <= 0
        ? 'var(--sz-2048-surface)'
        : `color-mix(in srgb, ${token(tone.fill)} ${tone.amount}%, var(--sz-2048-surface))`;
  const style = {
    '--sz-2048-fill': fill,
    '--sz-2048-ink': token(tone.ink),
    '--sz-2048-glow': String(tone.glow),
    '--sz-2048-digit': `${digitSize(value)}cqi`,
  };
  STYLE_CACHE.set(value, style);
  return style;
}

/**
 * Digit size as a share of the board's width (CSS `cqi`), so the number fills
 * its tile at any board size instead of being pinned to a breakpoint. Longer
 * numbers step down so four or five digits still fit with room to breathe.
 */
export function digitSize(value: number): number {
  const digits = String(value).length;
  if (digits <= 2) return 11;
  if (digits === 3) return 9;
  if (digits === 4) return 7.2;
  if (digits === 5) return 5.8;
  return 4.8;
}
