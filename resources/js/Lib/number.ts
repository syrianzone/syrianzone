/**
 * Numbers as the site prints them: Western digits grouped by thousands
 * (`-u-nu-latn`, AGENTS.md § Language & numerals), whatever the reader's
 * browser locale is. Put the result in a `dir="ltr"` island with
 * `tabular-nums` when it sits in Arabic text.
 */
const LOCALE = 'ar-SY-u-nu-latn';

const formatters = new Map<number, Intl.NumberFormat>();

function formatter(maximumFractionDigits: number): Intl.NumberFormat {
  let found = formatters.get(maximumFractionDigits);
  if (!found) {
    found = new Intl.NumberFormat(LOCALE, { maximumFractionDigits });
    formatters.set(maximumFractionDigits, found);
  }
  return found;
}

/** "1,250", "12.5": grouped Western digits; empty for no value. */
export function formatNumber(value: number | null | undefined, maximumFractionDigits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '';
  return formatter(maximumFractionDigits).format(value);
}

/** A large count said the Arabic way: the figure and the word that scales it. */
export interface CompactNumber {
  /** The digits, for a `dir="ltr"` island: `5.9`, `312`, `950`. */
  value: string;
  /** `مليون`, `ألف`, or empty below a thousand. */
  word: string;
}

/**
 * «5.9 مليون», «312 ألف», «950»: one decimal under ten of the unit, none above,
 * so a list of figures reads at a glance. The full figure belongs in a table.
 */
export function formatCompact(value: number): CompactNumber {
  const abs = Math.abs(value);
  const scaled = (divisor: number, word: string): CompactNumber => {
    const n = value / divisor;
    return { value: formatNumber(n, Math.abs(n) < 10 ? 1 : 0), word };
  };
  if (abs >= 999_500) return scaled(1_000_000, 'مليون');
  if (abs >= 1_000) return scaled(1_000, 'ألف');
  return { value: formatNumber(value, 0), word: '' };
}

/** `formatCompact` as one string, for text that is not split into spans (titles, `aria-label`s). */
export function formatCompactText(value: number): string {
  const { value: digits, word } = formatCompact(value);
  return word ? `${digits} ${word}` : digits;
}
