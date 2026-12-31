import { parseHslToken } from '@/Lib/theme';
import { buildRamp, type Rgb } from './nights';

/** Light that never left, and light that came back: silver and gold, from the stage's tokens, darkest first. */
const STOPS = {
  steady: ['bg', 'ramp-1', 'muted', 'ink'],
  returned: ['bg', 'ramp-3', 'accent', 'ramp-6'],
};

export type LightKind = keyof typeof STOPS;

/** 256 RGBA steps of one kind of light. */
export function lightRamp(style: CSSStyleDeclaration, kind: LightKind): Uint8ClampedArray {
  return buildRamp(STOPS[kind].map((token): Rgb => {
    const color = parseHslToken(style.getPropertyValue(`--nights-${token}`));
    if (!color) throw new Error('The night palette is missing.');
    return [color.r, color.g, color.b];
  }));
}
