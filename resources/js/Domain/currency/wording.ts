import { formatCurrencyNumber } from './converter';

/**
 * The noun forms Arabic needs after a number: exactly 1 → single and 2 → two
 * (both said without the digit), 3–10 → few, 11–99 → many; 100, 1,000 and
 * fractions take the singular noun `one` after the digit.
 * Intl.PluralRules('ar') picks the form.
 */
export interface CountForms {
    single: string;
    one: string;
    two: string;
    few: string;
    many: string;
}

const AR_PLURAL = new Intl.PluralRules('ar');

export const NOTE_FORMS: CountForms = { single: 'ورقة واحدة', one: 'ورقة', two: 'ورقتان', few: 'أوراق', many: 'ورقة' };

export const CASH_NOTE_FORMS: CountForms = {
    single: 'ورقة نقدية واحدة',
    one: 'ورقة نقدية',
    two: 'ورقتان نقديتان',
    few: 'أوراق نقدية',
    many: 'ورقة نقدية',
};

export const LIRA_FORMS: CountForms = { single: 'ليرة واحدة', one: 'ليرة', two: 'ليرتان', few: 'ليرات', many: 'ليرة' };

// After «تعادل» the noun is the object, so the dual reads «ليرتين» and
// one piastre and 11–99 piastres read «قرشاً».
const NEW_LIRA_OBJECT_FORMS: CountForms = {
    single: 'ليرة جديدة واحدة',
    one: 'ليرة جديدة',
    two: 'ليرتين جديدتين',
    few: 'ليرات جديدة',
    many: 'ليرة جديدة',
};

const PIASTRE_OBJECT_FORMS: CountForms = { single: 'قرشاً واحداً', one: 'قرش', two: 'قرشين', few: 'قروش', many: 'قرشاً' };

const PIASTRES_PER_LIRA = 100;

export function countPhrase(count: number, forms: CountForms): string {
    const category = AR_PLURAL.select(count);
    if (category === 'one') return forms.single;
    if (category === 'two') return forms.two;
    const noun = category === 'few' ? forms.few : category === 'many' ? forms.many : forms.one;
    return `${formatCurrencyNumber(count)} ${noun}`;
}

/** What an amount in new lira reads as after «تعادل»; under one lira it is given in piastres. */
export function newLiraEquivalent(amount: number): string {
    if (amount > 0 && amount < 1) {
        return countPhrase(Math.round(amount * PIASTRES_PER_LIRA), PIASTRE_OBJECT_FORMS);
    }
    return countPhrase(amount, NEW_LIRA_OBJECT_FORMS);
}
