import type { SuggestionCategoryOption } from '@/Domain/suggestions/types';

export const JUSTICE_SECTION_OPTIONS: readonly SuggestionCategoryOption[] = [
    { id: 'verdict', label: 'حكم قضائي أو محاكمة' },
    { id: 'detainee', label: 'موقوف لدى وزارة الداخلية' },
    { id: 'hierarchy', label: 'بطاقة في مجموعة الأوراق (الهيكلية)' },
    { id: 'general', label: 'ملاحظة عامة على القسم أو الإحصاءات' },
];

export const JUSTICE_VERDICT_STATUS_OPTIONS: readonly SuggestionCategoryOption[] = [
    { id: 'death', label: 'إعدام' },
    { id: 'life', label: 'السجن المؤبد' },
    { id: 'prison', label: 'سجن' },
    { id: 'trial', label: 'قيد المحاكمة' },
    { id: 'detained', label: 'موقوف' },
    { id: 'other', label: 'أخرى / غير محدد' },
];

export const JUSTICE_SECTION_LABELS: Record<string, string> = Object.fromEntries(
    JUSTICE_SECTION_OPTIONS.map((option) => [option.id, option.label]),
);

export const JUSTICE_VERDICT_STATUS_LABELS: Record<string, string> = Object.fromEntries(
    JUSTICE_VERDICT_STATUS_OPTIONS.map((option) => [option.id, option.label]),
);

export function formatJusticePayloadValue(key: string, value: string): string | null {
    if (key === 'section') {
        return JUSTICE_SECTION_LABELS[value] ?? null;
    }
    if (key === 'verdict_status') {
        return JUSTICE_VERDICT_STATUS_LABELS[value] ?? null;
    }
    return null;
}
