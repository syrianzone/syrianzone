import { describe, expect, it } from 'vitest';
import { CASH_NOTE_FORMS, LIRA_FORMS, NOTE_FORMS, countPhrase, liraAmount, liraNoun, newLiraEquivalent } from './wording';

describe('countPhrase', () => {
    it('follows Arabic number agreement for notes', () => {
        expect(countPhrase(1, NOTE_FORMS)).toBe('ورقة واحدة');
        expect(countPhrase(2, NOTE_FORMS)).toBe('ورقتان');
        expect(countPhrase(3, NOTE_FORMS)).toBe('3 أوراق');
        expect(countPhrase(10, NOTE_FORMS)).toBe('10 أوراق');
        expect(countPhrase(11, NOTE_FORMS)).toBe('11 ورقة');
        expect(countPhrase(20, NOTE_FORMS)).toBe('20 ورقة');
        expect(countPhrase(100, NOTE_FORMS)).toBe('100 ورقة');
        expect(countPhrase(103, NOTE_FORMS)).toBe('103 أوراق');
    });

    it('keeps the adjective in agreement too', () => {
        expect(countPhrase(2, CASH_NOTE_FORMS)).toBe('ورقتان نقديتان');
        expect(countPhrase(5, CASH_NOTE_FORMS)).toBe('5 أوراق نقدية');
        expect(countPhrase(1, CASH_NOTE_FORMS)).toBe('ورقة نقدية واحدة');
    });

    it('groups thousands with the Western digits the page uses', () => {
        expect(countPhrase(1200, NOTE_FORMS)).toBe('1,200 ورقة');
    });

    it('keeps the digit for 100 and for fractions, which take the singular', () => {
        expect(countPhrase(100, LIRA_FORMS)).toBe('100 ليرة');
        expect(countPhrase(1.5, LIRA_FORMS)).toBe('1.5 ليرة');
    });
});

describe('liraNoun', () => {
    it.each([
        [0, 'ليرة'], [1, 'ليرة'], [2, 'ليرة'], [3, 'ليرات'], [10, 'ليرات'], [11, 'ليرة'], [100, 'ليرة'],
        [102, 'ليرة'], [103, 'ليرات'], [1200, 'ليرة'], [5.5, 'ليرة'],
    ])('follows a figure of %d with %s', (amount, noun) => {
        expect(liraNoun(amount)).toBe(noun);
    });
});

describe('liraAmount', () => {
    it('counts the figure that is shown, not the fraction arithmetic leaves behind', () => {
        expect(0.07 * 100).not.toBe(7);
        expect(liraAmount(0.07 * 100, 'قديمة')).toBe('7 ليرات قديمة');
        expect(liraAmount(1.5, 'جديدة')).toBe('1.5 ليرة جديدة');
        expect(liraAmount(1003, 'قديمة')).toBe('1,003 ليرات قديمة');
    });
});

describe('newLiraEquivalent', () => {
    it('reads as the object of تعادل', () => {
        expect(newLiraEquivalent(1)).toBe('ليرة جديدة واحدة');
        expect(newLiraEquivalent(2)).toBe('ليرتين جديدتين');
        expect(newLiraEquivalent(5)).toBe('5 ليرات جديدة');
        expect(newLiraEquivalent(10)).toBe('10 ليرات جديدة');
        expect(newLiraEquivalent(20)).toBe('20 ليرة جديدة');
        expect(newLiraEquivalent(50)).toBe('50 ليرة جديدة');
    });

    it('gives amounts under one lira in piastres', () => {
        expect(newLiraEquivalent(0.5)).toBe('50 قرشاً');
        expect(newLiraEquivalent(0.05)).toBe('5 قروش');
        expect(newLiraEquivalent(0.01)).toBe('قرشاً واحداً');
    });
});
