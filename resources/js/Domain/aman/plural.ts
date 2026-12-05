export interface ArabicCountForms {
  /** Used for 1 (e.g. "بطاقة واحدة" or "بطاقة"). */
  one: string;
  /** Used for 2 (e.g. "بطاقتان"). */
  two: string;
  /** Used when n % 100 is in 3..10 (e.g. 3–10, 103–110 → "بطاقات"). */
  few: string;
  /** Used for 0 and counts whose last two digits are not 3..10 (e.g. 11–102, 111+ → "بطاقة"). */
  many: string;
}

/**
 * Formats an Arabic counted noun with Western digits and last-two-digit
 * tamyīz agreement (1, 2, n % 100 in 3–10 plural, otherwise singular; matches
 * docs/modules/promises.md).
 */
export function formatArabicCount(count: number, forms: ArabicCountForms): string {
  const n = Math.max(0, Math.trunc(count));
  if (n === 1) return forms.one;
  if (n === 2) return forms.two;
  const mod100 = n % 100;
  if (mod100 >= 3 && mod100 <= 10) return `${n} ${forms.few}`;
  return `${n} ${forms.many}`;
}

export const ARABIC_COUNTS = {
  card: {
    one: 'بطاقة واحدة',
    two: 'بطاقتان',
    few: 'بطاقات',
    many: 'بطاقة',
  },
  round: {
    one: 'جولة واحدة',
    two: 'جولتان',
    few: 'جولات',
    many: 'جولة',
  },
  step: {
    one: 'خطوة واحدة',
    two: 'خطوتان',
    few: 'خطوات',
    many: 'خطوة',
  },
  minute: {
    one: 'دقيقة واحدة',
    two: 'دقيقتان',
    few: 'دقائق',
    many: 'دقيقة',
  },
  safeSituation: {
    one: 'موقف آمن واحد',
    two: 'موقفان آمنان',
    few: 'مواقف آمنة',
    many: 'موقفاً آمناً',
  },
  trapSpotted: {
    one: 'حيلة مكشوفة واحدة',
    two: 'حيلتان مكشوفتان',
    few: 'حيل مكشوفة',
    many: 'حيلة مكشوفة',
  },
  flag: {
    one: 'علامة واحدة',
    two: 'علامتان',
    few: 'علامات',
    many: 'علامة',
  },
} as const satisfies Record<string, ArabicCountForms>;
