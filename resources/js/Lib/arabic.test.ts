import { describe, expect, it } from 'vitest';

import { normalizeArabic, toWesternDigits } from './arabic';
import foldCases from '../../data/search-fold.json';

/**
 * The server folds Arabic with `App\Support\ArabicSearch::fold()` and the
 * browser folds it here. A query has to match the same rows on both sides of
 * the wire, so both languages assert the same case table:
 * `resources/data/search-fold.json` (the PHP twin is
 * `tests/Unit/ArabicSearchTest.php`).
 */
describe('normalizeArabic', () => {
  for (const { note, input, fold } of foldCases) {
    it(`folds ${note} (${JSON.stringify(input)})`, () => {
      expect(normalizeArabic(input)).toBe(fold);
    });
  }

  it('folds both sides of a substring match', () => {
    expect(normalizeArabic('جامع الأموي')).toContain(normalizeArabic('الاموي'));
    expect(normalizeArabic('جامع الأموي')).toContain(normalizeArabic('الأموي'));
  });
});

describe('toWesternDigits', () => {
  it('turns Arabic-Indic and Persian digits into 0-9', () => {
    expect(toWesternDigits('٠١٢٣٤٥٦٧٨٩')).toBe('0123456789');
    expect(toWesternDigits('۰۱۲۳۴۵۶۷۸۹')).toBe('0123456789');
  });

  it('leaves letters, Western digits and punctuation alone', () => {
    expect(toWesternDigits('+963 (٠١١) 222-3334 طوارئ')).toBe('+963 (011) 222-3334 طوارئ');
  });
});
