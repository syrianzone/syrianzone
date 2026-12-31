import type { CSSProperties } from 'react';
import type { Member2026 } from './members2026';

export type Dim = 'governorate' | 'gender' | 'selection' | 'age' | 'social';

export const DIM_LABEL: Record<Dim, string> = {
    selection: 'طريقة الاختيار',
    governorate: 'المحافظة',
    gender: 'الجنس',
    age: 'الفئة العمرية',
    social: 'التواصل الاجتماعي',
};

/** What a seat's colour can say. The governorate is where the seat is, not a colour. */
export const COLOR_DIMS: readonly Dim[] = ['selection', 'gender', 'age', 'social'];

const UNKNOWN = 'غير محدد';

/** A pair of `--seat-*` colours in app.css: the tile, and what is drawn on it. */
type Tone = 'elected' | 'appointed' | 'quiet' | 'women' | 'online' | 'age-1' | 'age-2' | 'age-3' | 'age-4' | 'age-5';

export const seatColor = (tone: Tone): CSSProperties =>
    ({ '--seat': `hsl(var(--seat-${tone}))`, '--seat-ink': `hsl(var(--seat-${tone}-ink))` }) as CSSProperties;

/** Two groups that need each other take two colours; a group among many stands out from quiet ones; ages run from light to dark. */
const TONES: Record<string, Tone> = {
    انتخابات: 'elected', تعيين: 'appointed',
    F: 'women', M: 'quiet',
    has_social: 'online', no_social: 'quiet',
    lt30: 'age-1', '30s': 'age-2', '40s': 'age-3', '50s': 'age-4', '60p': 'age-5',
};

export const toneOf = (group: string): Tone => TONES[group] ?? 'quiet';

export const SOCIAL_LABEL: Record<string, string> = {
    has_social: 'لديه حساب',
    // Not "has none": an account nobody listed may still exist.
    no_social: 'لا حساب معروف',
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
}

/** The groups of a dimension: ages from young to old, everything else from the largest. */
export function seatGroups(members: readonly Member2026[], dim: Dim): SeatGroup[] {
    const counts = new Map<string, number>();
    members.forEach((m) => counts.set(groupOf(m, dim), (counts.get(groupOf(m, dim)) ?? 0) + 1));
    const ages = Object.keys(AGE_LABEL);
    return [...counts]
        .sort(([a, countA], [b, countB]) => (dim === 'age' ? ages.indexOf(a) - ages.indexOf(b) : countB - countA))
        .map(([key, count]) => ({ key, label: groupLabel(dim, key), count }));
}
