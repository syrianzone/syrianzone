import { formatArabicCount, type ArabicCountForms } from '@/Lib/arabicCount';
import { formatCurrencyNumber } from './converter';

export const NOTE_FORMS: ArabicCountForms = { one: 'ورقة واحدة', two: 'ورقتان', few: 'أوراق', many: 'ورقة' };

export const CASH_NOTE_FORMS: ArabicCountForms = {
    one: 'ورقة نقدية واحدة',
    two: 'ورقتان نقديتان',
    few: 'أوراق نقدية',
    many: 'ورقة نقدية',
};

export const LIRA_FORMS: ArabicCountForms = { one: 'ليرة واحدة', two: 'ليرتان', few: 'ليرات', many: 'ليرة' };

// After «تعادل» the noun is the object, so the dual reads «ليرتين» and
// one piastre and 11–99 piastres read «قرشاً».
const NEW_LIRA_OBJECT_FORMS: ArabicCountForms = {
    one: 'ليرة جديدة واحدة',
    two: 'ليرتين جديدتين',
    few: 'ليرات جديدة',
    many: 'ليرة جديدة',
};

const PIASTRE_OBJECT_FORMS: ArabicCountForms = { one: 'قرشاً واحداً', two: 'قرشين', few: 'قروش', many: 'قرشاً', hundred: 'قرش' };

const PIASTRES_PER_LIRA = 100;

/** `formatArabicCount` for money: thousands are grouped, a fraction takes the singular, and the noun follows the figure as shown. */
export function countPhrase(count: number, forms: ArabicCountForms): string {
    const digits = formatCurrencyNumber(count);
    const shown = Number(digits.replaceAll(',', ''));
    if (!Number.isInteger(shown)) return `${digits} ${forms.hundred ?? forms.many}`;
    return formatArabicCount(shown, forms).replace(/^\d+/, digits);
}

/** The noun after a figure that always keeps its digits, such as the converter's result: «10 ليرات», «2 ليرة». */
export function liraNoun(amount: number): string {
    return countPhrase(amount, { ...LIRA_FORMS, one: '1 ليرة', two: '2 ليرة' }).split(' ')[1];
}

/** An amount in a sentence, with its digits: «5 ليرات جديدة». */
export function liraAmount(amount: number, kind: 'جديدة' | 'قديمة'): string {
    return `${formatCurrencyNumber(amount)} ${liraNoun(amount)} ${kind}`;
}

/** What an amount in new lira reads as after «تعادل»; under one lira it is given in piastres. */
export function newLiraEquivalent(amount: number): string {
    if (amount > 0 && amount < 1) {
        return countPhrase(Math.round(amount * PIASTRES_PER_LIRA), PIASTRE_OBJECT_FORMS);
    }
    return countPhrase(amount, NEW_LIRA_OBJECT_FORMS);
}
