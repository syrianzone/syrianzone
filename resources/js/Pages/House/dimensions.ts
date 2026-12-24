import type { Member2026 } from './members2026';

/** What a seat's colour says. */
export type Dim = 'governorate' | 'gender' | 'selection' | 'age' | 'social';

export const DIMENSIONS: ReadonlyArray<{ dim: Dim; label: string }> = [
    { dim: 'selection', label: 'طريقة التعيين' },
    { dim: 'governorate', label: 'المحافظة' },
    { dim: 'gender', label: 'الجنس' },
    { dim: 'age', label: 'الفئة العمرية' },
    { dim: 'social', label: 'التواصل الاجتماعي' },
];

const UNKNOWN = 'غير محدد';
/**
 * The theme's own chart colours. Eight of the 14 themes name none, so each falls
 * back to a colour every theme has. Blue and saffron stay apart for a
 * colour-blind reader in all of them.
 */
const BLUE = 'hsl(var(--chart-1, var(--info)))';
const SAFFRON = 'hsl(var(--chart-2, var(--sz-node)))';
export const OTHER_COLOR = 'hsl(var(--chart-5, var(--muted-foreground)))';

const SELECTION_COLOR: Record<string, string> = { انتخابات: BLUE, تعيين: SAFFRON };
const GENDER_COLOR: Record<string, string> = { M: 'hsl(var(--chart-3, var(--info)))', F: 'hsl(var(--chart-4, var(--sz-node)))' };
const SOCIAL_COLOR: Record<string, string> = { has_social: BLUE, no_social: OTHER_COLOR };
/** Ages have an order, so they take the atlas ramp from light to dark. */
const AGE_COLOR: Record<string, string> = {
    lt30: 'var(--atlas-seq-2)',
    '30s': 'var(--atlas-seq-3)',
    '40s': 'var(--atlas-seq-4)',
    '50s': 'var(--atlas-seq-5)',
    '60p': 'hsl(var(--foreground))',
};
/** Fourteen names need fourteen hues, more than a theme has. */
const GOVERNORATE_COLORS = ['#cb6d62', '#8a5100', '#8b902d', '#10703a', '#00a5a9', '#005d95', '#a482d2', '#854079', '#556A4E', '#A73F46', '#b5892e', '#5b7fa6', '#7a5c3e', '#4e8a7a'];

export const SOCIAL_LABEL: Record<string, string> = {
    has_social: 'لديه حساب',
    no_social: 'بدون حساب',
};

export const AGE_LABEL: Record<string, string> = {
    lt30: 'أقل من 30',
    '30s': '30-39',
    '40s': '40-49',
    '50s': '50-59',
    '60p': '60+',
    [UNKNOWN]: UNKNOWN,
};

export function socialGroupOf(m: Member2026): 'has_social' | 'no_social' {
    return m.facebook_url?.trim() || m.twitter_url?.trim() ? 'has_social' : 'no_social';
}

export function ageGroupOf(m: Member2026): string {
    const year = parseInt(m.birth_year, 10);
    if (!year || year < 1900 || year > 2100) return UNKNOWN;
    const age = new Date().getFullYear() - year;
    if (age < 30) return 'lt30';
    if (age < 40) return '30s';
    if (age < 50) return '40s';
    if (age < 60) return '50s';
    return '60p';
}

export function groupOf(m: Member2026, dim: Dim): string {
    if (dim === 'gender') return m.gender === 'F' ? 'F' : 'M';
    if (dim === 'selection') return m.selection_method || UNKNOWN;
    if (dim === 'age') return ageGroupOf(m);
    if (dim === 'social') return socialGroupOf(m);
    return m.governorate_ar || UNKNOWN;
}

export function groupLabel(dim: Dim, key: string): string {
    if (dim === 'gender') return key === 'F' ? 'إناث' : 'ذكور';
    if (dim === 'age') return AGE_LABEL[key] ?? key;
    if (dim === 'social') return SOCIAL_LABEL[key] ?? key;
    return key;
}

export interface SeatGroup {
    key: string;
    label: string;
    count: number;
    color: string;
}

/** The groups of a dimension: ages from young to old, everything else from the largest. */
export function seatGroups(members: readonly Member2026[], dim: Dim): SeatGroup[] {
    const counts = new Map<string, number>();
    members.forEach((m) => counts.set(groupOf(m, dim), (counts.get(groupOf(m, dim)) ?? 0) + 1));
    const ages = Object.keys(AGE_LABEL);
    const alphabetical = [...counts.keys()].sort();
    const colorOf = (key: string): string => {
        if (dim === 'gender') return GENDER_COLOR[key];
        if (dim === 'selection') return SELECTION_COLOR[key] ?? OTHER_COLOR;
        if (dim === 'age') return AGE_COLOR[key] ?? OTHER_COLOR;
        if (dim === 'social') return SOCIAL_COLOR[key];
        return GOVERNORATE_COLORS[alphabetical.indexOf(key) % GOVERNORATE_COLORS.length];
    };
    return [...counts]
        .sort(([a, countA], [b, countB]) => (dim === 'age' ? ages.indexOf(a) - ages.indexOf(b) : countB - countA))
        .map(([key, count]) => ({ key, label: groupLabel(dim, key), count, color: colorOf(key) }));
}
