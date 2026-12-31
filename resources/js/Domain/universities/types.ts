export type UniversitySector = 'public' | 'private' | 'higher_institute' | 'virtual';

export type UniversityFeeTier = 'free' | 'low' | 'medium' | 'high';

export type UniversityLanguageCode = 'ar' | 'en' | 'fr';

export interface UniversityMajor {
    name_ar: string;
    name_en: string;
    degree_ar: string;
    duration_years: number | null;
    note_ar?: string | null;
}

export interface UniversityGovWebBadge {
    slug: string;
    url: string;
    score: number | null;
    health_status: string;
}

export interface UniversityAttribution {
    project: string;
    authorHandle: string;
    repoUrl: string;
    liveUrl?: string;
    noteAr: string;
}

export interface UniversityMeta {
    fees_academic_year: string;
    fees_disclaimer_ar: string;
    last_reviewed: string;
    attribution: UniversityAttribution | null;
}

/** One campus pin/card item rendered on `/universities`. */
export interface UniversityCampusItem {
    id: number;
    slug: string;
    university_slug: string;
    university_url: string;
    university_name_ar: string;
    university_name_en: string;
    short_name: string | null;
    aliases: string[];
    sector: UniversitySector;
    founded_year: number | null;
    logo_url: string | null;
    website_url: string | null;
    socials: Record<string, string>;
    gov_web: UniversityGovWebBadge | null;
    fee_tier: UniversityFeeTier;
    fees_summary_ar: string;
    fees_annual_range_syp: string | null;
    fees_annual_range_usd: string | null;
    fees_notes_ar: string | null;
    fees_academic_year: string | null;
    languages: UniversityLanguageCode[];
    admission_note_ar: string | null;
    data_status: string;
    is_multi_campus: boolean;
    campuses_count: number;
    campus_label_ar: string | null;
    name_ar: string;
    name_en: string;
    governorate_id: string;
    governorate_ar: string;
    city_ar: string;
    lat: number;
    lng: number;
    google_maps_query_ar: string | null;
    address_ar: string | null;
    phones: string[];
    email: string | null;
    briefing_ar: string;
    highlights: string[];
    majors: UniversityMajor[];
    facilities: string[];
    transit_url: string | null;
    transit_city_ar: string | null;
}

export interface UniversityGovernorateOption {
    id: string;
    name_ar: string;
    name_en: string;
    lat: number;
    lng: number;
    count: number;
}

export interface UniversitiesHubStats {
    universities: number;
    campuses: number;
    governorates: number;
    public: number;
    private: number;
    higher_institute: number;
    virtual: number;
}

export interface UniversitiesHubProps {
    campuses: UniversityCampusItem[];
    governorates: UniversityGovernorateOption[];
    stats: UniversitiesHubStats;
    meta: UniversityMeta;
}

/** One campus inside `/universities/{slug}`. */
export interface UniversityDetailCampus {
    id: number;
    slug: string;
    university_slug: string;
    is_primary: boolean;
    campus_label_ar: string | null;
    campus_label_en: string | null;
    name_ar: string;
    name_en: string;
    governorate_id: string;
    governorate_ar: string;
    city_ar: string;
    city_en: string | null;
    lat: number;
    lng: number;
    google_maps_query_ar: string | null;
    address_ar: string | null;
    phones: string[];
    email: string | null;
    briefing_ar: string;
    highlights: string[];
    majors: UniversityMajor[];
    facilities: string[];
    fees_notes_ar: string | null;
    transit_url: string | null;
    transit_city_ar: string | null;
}

export interface UniversityDetailRecord {
    id: number;
    slug: string;
    url: string;
    official_entity_id: string | null;
    sector: UniversitySector;
    name_ar: string;
    name_en: string;
    short_name: string | null;
    aliases: string[];
    founded_year: number | null;
    website_url: string | null;
    logo_url: string | null;
    socials: Record<string, string>;
    gov_web: UniversityGovWebBadge | null;
    jobs_portal_url: string | null;
    briefing_ar: string;
    briefing_en: string | null;
    highlights: string[];
    fee_tier: UniversityFeeTier;
    fees_summary_ar: string;
    fees_annual_range_syp: string | null;
    fees_annual_range_usd: string | null;
    fees_notes_ar: string | null;
    fees_academic_year: string | null;
    fees_source_url: string | null;
    languages: UniversityLanguageCode[];
    admission_note_ar: string | null;
    data_status: string;
    governorate_ids: string[];
    campuses_count: number;
    campuses: UniversityDetailCampus[];
}

export interface RelatedUniversityCard {
    slug: string;
    url: string;
    name_ar: string;
    short_name: string | null;
    sector: UniversitySector;
    fee_tier: UniversityFeeTier;
    logo_url: string | null;
    city_ar: string;
    campuses_count: number;
}

export interface UniversityShowProps {
    university: UniversityDetailRecord;
    related: RelatedUniversityCard[];
    related_by_governorate?: Record<string, RelatedUniversityCard[]>;
    meta: UniversityMeta;
}

/** Compact item shown on `/governorates/{id}`. */
export interface GovernorateUniversityItem {
    slug: string;
    campus_slug: string;
    name_ar: string;
    campus_label_ar: string | null;
    sector: UniversitySector;
    fee_tier: UniversityFeeTier;
    city_ar: string;
    url: string;
}

/** Compact summary shown on `/ministries/higher-education`. */
export interface MinistryUniversitiesSummary {
    universities_count: number;
    campuses_count: number;
    public_count: number;
    private_count: number;
    higher_institutes_count: number;
    virtual_count: number;
    featured: Array<{
        slug: string;
        name_ar: string;
        sector: UniversitySector;
        url: string;
    }>;
}
