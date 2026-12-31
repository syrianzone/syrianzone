import { normalizeArabic } from '@/Lib/arabic';
import type {
    UniversityCampusItem,
    UniversityFeeTier,
    UniversityLanguageCode,
    UniversitySector,
} from './types';

export const MAX_COMPARE_CAMPUSES = 4;

export const SECTOR_LABELS: Record<UniversitySector, string> = {
    public: 'حكومية',
    private: 'خاصة',
    higher_institute: 'معهد عالٍ',
    virtual: 'افتراضية',
};

export const SECTOR_TAB_LABELS: Record<'all' | UniversitySector, string> = {
    all: 'الكل',
    public: 'حكومية',
    private: 'خاصة',
    higher_institute: 'معاهد عليا',
    virtual: 'افتراضية',
};

export const FEE_TIER_LABELS: Record<UniversityFeeTier, string> = {
    free: 'مجاني / رسوم موازي',
    low: 'رسوم منخفضة',
    medium: 'أقساط متوسطة',
    high: 'أقساط مرتفعة',
};

export const FEE_TIER_RANK: Record<UniversityFeeTier, number> = {
    free: 0,
    low: 1,
    medium: 2,
    high: 3,
};

export const LANGUAGE_LABELS: Record<UniversityLanguageCode, string> = {
    ar: 'العربية',
    en: 'الإنجليزية',
    fr: 'الفرنسية',
};

export type UniversitySort = 'default' | 'name' | 'founded' | 'fees';

export interface UniversityFilterState {
    sector: 'all' | UniversitySector;
    governorate: string;
    feeTier: 'all' | UniversityFeeTier;
    search: string;
    sort: UniversitySort;
    savedOnly: boolean;
}

const haystackCache = new WeakMap<UniversityCampusItem, string>();

export function campusSearchKey(item: UniversityCampusItem): string {
    const cached = haystackCache.get(item);
    if (cached !== undefined) return cached;

    const raw = [
        item.name_ar,
        item.name_en,
        item.university_name_ar,
        item.university_name_en,
        item.short_name ?? '',
        item.campus_label_ar ?? '',
        item.city_ar,
        item.governorate_ar,
        item.governorate_id,
        item.briefing_ar,
        ...item.aliases,
        ...item.majors.flatMap((m) => [m.name_ar, m.name_en]),
    ].join(' ');

    const normalized = normalizeArabic(raw);
    haystackCache.set(item, normalized);
    return normalized;
}

export function filterCampuses(
    campuses: readonly UniversityCampusItem[],
    filter: UniversityFilterState,
    savedSlugs: ReadonlySet<string>,
): UniversityCampusItem[] {
    const q = normalizeArabic(filter.search.trim());
    const tokens = q === '' ? [] : q.split(/\s+/).filter(Boolean);

    const matched = campuses.filter((item) => {
        if (filter.sector !== 'all' && item.sector !== filter.sector) return false;
        if (filter.governorate !== 'all' && item.governorate_id !== filter.governorate) return false;
        if (filter.feeTier !== 'all' && item.fee_tier !== filter.feeTier) return false;
        if (filter.savedOnly && !savedSlugs.has(item.slug)) return false;

        if (tokens.length > 0) {
            const hay = campusSearchKey(item);
            for (const token of tokens) {
                if (!hay.includes(token)) return false;
            }
        }
        return true;
    });

    if (filter.sort === 'default') return matched;

    return matched.toSorted((a, b) => {
        switch (filter.sort) {
            case 'name':
                return a.name_ar.localeCompare(b.name_ar, 'ar');
            case 'founded': {
                const ay = a.founded_year ?? 9999;
                const by = b.founded_year ?? 9999;
                return ay - by || a.name_ar.localeCompare(b.name_ar, 'ar');
            }
            case 'fees':
                return FEE_TIER_RANK[a.fee_tier] - FEE_TIER_RANK[b.fee_tier] || a.name_ar.localeCompare(b.name_ar, 'ar');
            default:
                return 0;
        }
    });
}

export function googleMapsDirectionsUrl(
    nameAr: string,
    governorateAr: string,
    googleMapsQueryAr?: string | null,
): string {
    const cleanName = nameAr.replace(/\s*\([^)]*\)\s*/g, ' ').trim();
    const destination = googleMapsQueryAr?.trim() || `${cleanName}، ${governorateAr}، سوريا`;
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`;
}

export function cleanPhoneHref(phone: string): string {
    const digits = phone.replace(/[^\d+]/g, '');
    return `tel:${digits}`;
}

export function universityInitials(nameAr: string, shortName?: string | null): string {
    if (shortName && shortName.trim().length > 0 && shortName.trim().length <= 5) {
        return shortName.trim().toUpperCase();
    }
    const words = nameAr
        .replace(/^(جامعة|الجامعة|المعهد\s+العالي)\s+/u, '')
        .trim()
        .split(/\s+/)
        .filter(Boolean);
    return words.slice(0, 2).map((w) => w[0]).join('') || 'ج';
}

const SAVED_STORAGE_KEY = 'sz:universities:saved:v1';

export function readSavedCampusSlugs(): string[] {
    if (typeof window === 'undefined') return [];
    try {
        const raw = window.localStorage.getItem(SAVED_STORAGE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
    } catch {
        return [];
    }
}

export function writeSavedCampusSlugs(slugs: string[]): void {
    if (typeof window === 'undefined') return;
    try {
        window.localStorage.setItem(SAVED_STORAGE_KEY, JSON.stringify(slugs));
    } catch {
        // Ignore storage errors in private mode.
    }
}
