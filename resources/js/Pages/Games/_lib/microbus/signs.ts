import type { CarKind } from './writings';

/** Drivers write on their cars in one hand, whatever font the reader chose for the site. */
export const SIGN_FONT = "'IBM Plex Sans Arabic'";

/** Where the writing goes on a car, and its colours. */
export interface Sign {
  x: number;
  y: number;
  w: number;
  h: number;
  paper: string;
  ink: string;
}

/** On the backs of `Car.tsx`: each is 240 wide and 180 high, and stands on 176. */
export const SIGNS: Record<CarKind, Sign> = {
  truck: { x: 36, y: 44, w: 168, h: 72, paper: '#0f6f73', ink: '#fff3c4' },
  suzuki: { x: 36, y: 66, w: 168, h: 58, paper: '#2f62b8', ink: '#fff' },
  tuk: { x: 52, y: 58, w: 136, h: 62, paper: '#f2a51e', ink: '#1b1035' },
  saba: { x: 48, y: 84, w: 144, h: 46, paper: '#d8352f', ink: '#fff' },
  van: { x: 50, y: 78, w: 140, h: 52, paper: '#fffdf6', ink: '#c5221d' },
};
/** Under the back window of our own bus. */
export const OUR_SIGN: Sign = { x: 66, y: 134, w: 188, h: 66, paper: '#fffdf6', ink: '#c5221d' };

export interface Words {
  lines: readonly string[];
  /** The longest line at 100px. */
  wide: number;
}

export interface Lettering {
  /** The largest letters that let every line into the sign. */
  size: number;
  x: number;
  /** Where each line stands. */
  rows: { text: string; y: number }[];
}

export function lettering({ lines, wide }: Words, { x, y, w, h }: Sign): Lettering {
  const size = Math.min(h / (lines.length * 1.32), (w * 94) / wide);
  const step = size * 1.28;
  const first = y + h / 2 - ((lines.length - 1) * step) / 2 + size * 0.32;
  return { size, x: x + w / 2, rows: lines.map((text, i) => ({ text, y: first + i * step })) };
}
