export interface ArabicCountForms {
  /** Used for 1 (e.g. "بطاقة واحدة" or "بطاقة"). */
  one: string;
  /** Used for 2 (e.g. "بطاقتان"). */
  two: string;
  /** Used when n % 100 is in 3..10 (e.g. 3–10, 103–110 → "بطاقات"). */
  few: string;
  /** Used when n % 100 is in 11..99 (e.g. 11–99, 111–199 → "عضواً"). */
  many: string;
  /** Used for 0 and when n % 100 is in 0..2 (e.g. 100, 101, 202 → "عضو"). Defaults to `many`, which is the same word for nouns ending in ة. */
  hundred?: string;
}

/**
 * Formats an Arabic counted noun with Western digits and last-two-digit
 * tamyīz agreement (matches docs/modules/promises.md). 1 and 2 are written
 * without the numeral, as Arabic does.
 */
export function formatArabicCount(count: number, forms: ArabicCountForms): string {
  const n = Math.max(0, Math.trunc(count));
  if (n === 1) return forms.one;
  if (n === 2) return forms.two;
  const mod100 = n % 100;
  if (mod100 >= 3 && mod100 <= 10) return `${n} ${forms.few}`;
  if (mod100 <= 2) return `${n} ${forms.hundred ?? forms.many}`;
  return `${n} ${forms.many}`;
}
