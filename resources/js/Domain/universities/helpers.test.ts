import { describe, expect, it } from 'vitest';
import {
    filterCampuses,
    googleMapsDirectionsUrl,
    universityInitials,
    type UniversityFilterState,
} from './helpers';
import type { UniversityCampusItem } from './types';

function makeCampus(overrides: Partial<UniversityCampusItem> = {}): UniversityCampusItem {
    return {
        id: 1,
        slug: 'damascus-university-baramkeh',
        university_slug: 'damascus-university',
        university_url: '/universities/damascus-university',
        university_name_ar: 'جامعة دمشق',
        university_name_en: 'Damascus University',
        short_name: 'DU',
        aliases: ['الجامعة السورية'],
        sector: 'public',
        founded_year: 1923,
        logo_url: null,
        website_url: 'https://www.damascusuniversity.edu.sy',
        socials: {},
        gov_web: null,
        fee_tier: 'free',
        fees_summary_ar: 'مجاني (عام) / رسوم موازي',
        fees_annual_range_syp: 'عام: رمزي',
        fees_annual_range_usd: null,
        fees_notes_ar: null,
        fees_academic_year: '2025–2026',
        languages: ['ar', 'en'],
        admission_note_ar: null,
        data_status: 'official-info',
        is_multi_campus: true,
        campuses_count: 6,
        campus_label_ar: 'المجمع الرئيسي (البرامكة)',
        name_ar: 'جامعة دمشق – المجمع الرئيسي (البرامكة)',
        name_en: 'Damascus University — Baramkeh',
        governorate_id: 'damascus',
        governorate_ar: 'دمشق',
        city_ar: 'دمشق (البرامكة)',
        lat: 33.5111,
        lng: 36.2886,
        google_maps_query_ar: 'جامعة دمشق البرامكة، دمشق، سوريا',
        address_ar: 'البرامكة، دمشق',
        phones: ['+963 11 3392 3000'],
        email: null,
        briefing_ar: 'المقر المركزي ورئاسة جامعة دمشق.',
        highlights: [],
        majors: [
            { name_ar: 'الهندسة المدنية', name_en: 'Civil Engineering', degree_ar: 'إجازة في الهندسة', duration_years: 5 },
        ],
        facilities: [],
        transit_url: null,
        transit_city_ar: null,
        ...overrides,
    };
}

const DEFAULT_FILTER: UniversityFilterState = {
    sector: 'all',
    governorate: 'all',
    feeTier: 'all',
    search: '',
    sort: 'default',
    savedOnly: false,
};

describe('universities helpers', () => {
    const items = [
        makeCampus(),
        makeCampus({
            id: 2,
            slug: 'syrian-private-university',
            university_slug: 'syrian-private-university',
            university_name_ar: 'الجامعة السورية الخاصة',
            university_name_en: 'Syrian Private University',
            short_name: 'SPU',
            aliases: [],
            sector: 'private',
            founded_year: 2005,
            fee_tier: 'high',
            name_ar: 'الجامعة السورية الخاصة',
            name_en: 'Syrian Private University',
            governorate_id: 'rural-damascus',
            governorate_ar: 'ريف دمشق',
            city_ar: 'الكسوة',
            majors: [
                { name_ar: 'الطب البشري', name_en: 'Human Medicine', degree_ar: 'إجازة', duration_years: 6 },
            ],
        }),
        makeCampus({
            id: 3,
            slug: 'latakia-university',
            university_slug: 'latakia-university',
            university_name_ar: 'جامعة اللاذقية',
            university_name_en: 'Latakia University',
            short_name: null,
            aliases: ['جامعة تشرين', 'تشرين'],
            sector: 'public',
            founded_year: 1971,
            fee_tier: 'free',
            name_ar: 'جامعة اللاذقية',
            name_en: 'Latakia University',
            governorate_id: 'latakia',
            governorate_ar: 'اللاذقية',
            city_ar: 'اللاذقية',
            majors: [],
        }),
    ];

    it('filters by sector, governorate, fee tier, and bilingual search including aliases and majors', () => {
        expect(filterCampuses(items, { ...DEFAULT_FILTER, sector: 'private' }, new Set()).map((x) => x.slug)).toEqual([
            'syrian-private-university',
        ]);

        expect(filterCampuses(items, { ...DEFAULT_FILTER, search: 'تشرين' }, new Set()).map((x) => x.slug)).toEqual([
            'latakia-university',
        ]);

        expect(filterCampuses(items, { ...DEFAULT_FILTER, search: 'spu medicine' }, new Set()).map((x) => x.slug)).toEqual([
            'syrian-private-university',
        ]);

        expect(
            filterCampuses(items, { ...DEFAULT_FILTER, savedOnly: true }, new Set(['latakia-university'])).map((x) => x.slug),
        ).toEqual(['latakia-university']);
    });

    it('sorts by founding year and fee tier', () => {
        expect(filterCampuses(items, { ...DEFAULT_FILTER, sort: 'founded' }, new Set()).map((x) => x.slug)).toEqual([
            'damascus-university-baramkeh',
            'latakia-university',
            'syrian-private-university',
        ]);

        expect(filterCampuses(items, { ...DEFAULT_FILTER, sort: 'fees' }, new Set())[2]?.slug).toBe(
            'syrian-private-university',
        );
    });

    it('builds clean Google Maps directions URLs and monogram initials', () => {
        expect(googleMapsDirectionsUrl('جامعة دمشق (البرامكة)', 'دمشق')).toContain(
            encodeURIComponent('جامعة دمشق، دمشق، سوريا'),
        );
        expect(universityInitials('الجامعة السورية الخاصة', 'SPU')).toBe('SPU');
        expect(universityInitials('جامعة دمشق', null)).toBe('د');
    });
});
