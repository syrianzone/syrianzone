// The bars of «2048» are laurel soap: pale when it is poured, green while it is
// fresh, and gold, then brown, as it ages in the store. Fixed colours, like the
// rest of a game's world; `palette2048.test.ts` checks that every number can be
// read and that no two bars in a row look alike.

export interface Soap {
  /** The bar and what is stamped on it, as HSL triplets. */
  bar: string;
  ink: string;
}

const DARK = '80 60% 9%';
const CREAM = '54 80% 93%';

export const SOAPS: Record<number, Soap> = {
  2: { bar: '62 56% 82%', ink: DARK },
  4: { bar: '70 56% 65%', ink: DARK },
  8: { bar: '80 50% 48%', ink: DARK },
  16: { bar: '112 38% 34%', ink: CREAM },
  32: { bar: '160 56% 18%', ink: CREAM },
  64: { bar: '46 62% 45%', ink: DARK },
  128: { bar: '34 88% 61%', ink: DARK },
  256: { bar: '22 86% 51%', ink: DARK },
  512: { bar: '10 68% 37%', ink: CREAM },
  1024: { bar: '340 58% 28%', ink: CREAM },
  2048: { bar: '45 96% 60%', ink: DARK },
};

/** Past 2048 nothing is left to age: ivory. */
export const IVORY: Soap = { bar: '48 70% 95%', ink: DARK };

export const soapOf = (value: number): Soap => SOAPS[value] ?? IVORY;

/** From here on a bar carries the laurel wreath of the soap maker. */
export const SEALED = 128;

/** How large its number is, in hundredths of the tray: longer ones step down to stay inside the bar. */
export function digitSize(value: number): number {
  const digits = String(value).length;
  if (digits <= 2) return 11;
  if (digits === 3) return 8.6;
  if (digits === 4) return 6.8;
  if (digits === 5) return 5.6;
  return 4.6;
}

/** What `soap.css` paints a bar from. */
export function soapStyle(value: number): Record<string, string> {
  const { bar, ink } = soapOf(value);
  return {
    '--soap': bar,
    '--soap-ink': ink,
    '--press': ink === DARK ? 'rgb(255 255 255 / 0.45)' : 'rgb(0 0 0 / 0.45)',
    '--digit': String(digitSize(value)),
  };
}
