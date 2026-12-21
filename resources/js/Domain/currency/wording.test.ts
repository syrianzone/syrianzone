import { describe, expect, it } from 'vitest';
import { CASH_NOTE_FORMS, NOTE_FORMS, countPhrase, newLiraEquivalent } from './wording';

describe('countPhrase', () => {
    it('follows Arabic number agreement for notes', () => {
        expect(countPhrase(1, NOTE_FORMS)).toBe('1 ورقة');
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
        expect(countPhrase(1, CASH_NOTE_FORMS)).toBe('1 ورقة نقدية');
    });

    it('groups thousands with the Western digits the page uses', () => {
        expect(countPhrase(1200, NOTE_FORMS)).toBe('1,200 ورقة');
    });
});

describe('newLiraEquivalent', () => {
    it('reads as the object of تعادل', () => {
        expect(newLiraEquivalent(1)).toBe('1 ليرة جديدة');
        expect(newLiraEquivalent(2)).toBe('ليرتين جديدتين');
        expect(newLiraEquivalent(5)).toBe('5 ليرات جديدة');
        expect(newLiraEquivalent(10)).toBe('10 ليرات جديدة');
        expect(newLiraEquivalent(20)).toBe('20 ليرة جديدة');
        expect(newLiraEquivalent(50)).toBe('50 ليرة جديدة');
    });

    it('gives amounts under one lira in piastres', () => {
        expect(newLiraEquivalent(0.5)).toBe('50 قرشاً');
        expect(newLiraEquivalent(0.05)).toBe('5 قروش');
    });
});
