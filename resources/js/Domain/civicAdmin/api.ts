import { api, API_V1, type ApiEnvelope } from '@/Lib/api';

export type CrossingType = 'crossing' | 'port';
export type CrossingStatus = 'open' | 'closed' | 'opening_soon' | 'unknown';

export interface AdminCrossing {
    id: number;
    slug: string;
    name_ar: string;
    name_en: string | null;
    country: string | null;
    governorate: string | null;
    type: CrossingType;
    status: CrossingStatus;
    hours_ar: string | null;
    notes_ar: string | null;
    phone: string | null;
    lat: number | null;
    lng: number | null;
    sort_order: number;
    is_active: boolean;
    meta?: Record<string, unknown> | null;
    created_at?: string | null;
    updated_at?: string | null;
}

export interface CrossingPayload {
    slug?: string | null;
    name_ar: string;
    name_en?: string | null;
    country?: string | null;
    governorate?: string | null;
    type?: CrossingType;
    status?: CrossingStatus;
    hours_ar?: string | null;
    notes_ar?: string | null;
    phone?: string | null;
    lat?: number | null;
    lng?: number | null;
    sort_order?: number;
    is_active?: boolean;
    meta?: Record<string, unknown> | null;
}

export interface CivicOfficialEntityOption {
    id: string;
    name_ar: string;
    name: string;
    category_id: string;
}

export interface AdminSyrianSite {
    id: number;
    slug: string;
    name: string;
    description: string | null;
    url: string;
    canonical_host?: string | null;
    category: string | null;
    tags: string[] | null;
    icon_url: string | null;
    official_entity_id: string | null;
    track_in_gov_web: boolean;
    is_active: boolean;
    sort_order: number;
    created_at?: string | null;
    updated_at?: string | null;
}

export interface SyrianSitePayload {
    slug?: string | null;
    name: string;
    description?: string | null;
    url: string;
    category?: string | null;
    tags?: string[] | null;
    icon_url?: string | null;
    official_entity_id?: string | null;
    track_in_gov_web?: boolean;
    is_active?: boolean;
    sort_order?: number;
}

export type HouseMemberGender = 'M' | 'F';
export type HouseMemberStatus = 'active' | 'resigned' | 'dead' | 'inactive';

export interface AdminHouseMember {
    id: number;
    name_ar: string;
    governorate_ar: string | null;
    governorate_id: string | null;
    govt_official_id?: string | null;
    district: string | null;
    town: string | null;
    gender: HouseMemberGender | null;
    birth_year: number | null;
    age: number | null;
    selection_method: string | null;
    category: string | null;
    status: HouseMemberStatus;
    member_number: string | null;
    management_position: string | null;
    facebook_url: string | null;
    twitter_url: string | null;
    created_at?: string | null;
    updated_at?: string | null;
}

export interface HouseMemberPayload {
    name_ar: string;
    governorate_ar?: string | null;
    governorate_id?: string | null;
    govt_official_id?: string | null;
    district?: string | null;
    town?: string | null;
    gender?: HouseMemberGender | null;
    birth_year?: number | null;
    age?: number | null;
    selection_method?: string | null;
    category?: string | null;
    status?: HouseMemberStatus;
    member_number?: string | null;
    management_position?: string | null;
    facebook_url?: string | null;
    twitter_url?: string | null;
}

export const crossingsAdminApi = {
    async create(payload: CrossingPayload): Promise<AdminCrossing> {
        return (await api.post<ApiEnvelope<AdminCrossing>>(`${API_V1}/admin/crossings`, payload)).data;
    },

    async update(id: number, payload: Partial<CrossingPayload>): Promise<AdminCrossing> {
        return (await api.put<ApiEnvelope<AdminCrossing>>(`${API_V1}/admin/crossings/${id}`, payload)).data;
    },

    async remove(id: number): Promise<void> {
        await api.delete(`${API_V1}/admin/crossings/${id}`);
    },
};

export const sitesAdminApi = {
    async create(payload: SyrianSitePayload): Promise<AdminSyrianSite> {
        return (await api.post<ApiEnvelope<AdminSyrianSite>>(`${API_V1}/admin/sites`, payload)).data;
    },

    async update(id: number, payload: Partial<SyrianSitePayload>): Promise<AdminSyrianSite> {
        return (await api.put<ApiEnvelope<AdminSyrianSite>>(`${API_V1}/admin/sites/${id}`, payload)).data;
    },

    async remove(id: number): Promise<void> {
        await api.delete(`${API_V1}/admin/sites/${id}`);
    },
};

export const houseAdminApi = {
    async create(payload: HouseMemberPayload): Promise<AdminHouseMember> {
        return (await api.post<ApiEnvelope<AdminHouseMember>>(`${API_V1}/admin/house/members`, payload)).data;
    },

    async update(id: number, payload: Partial<HouseMemberPayload>): Promise<AdminHouseMember> {
        return (await api.put<ApiEnvelope<AdminHouseMember>>(`${API_V1}/admin/house/members/${id}`, payload)).data;
    },

    async remove(id: number): Promise<void> {
        await api.delete(`${API_V1}/admin/house/members/${id}`);
    },
};

export interface DirectoryHostLookupResult {
    host: string;
    found: boolean;
    total_matches: number;
    official_entities: Array<{
        id: string;
        name_ar: string;
        name: string;
        category_id: string;
        url: string;
        is_active: boolean;
    }>;
    gov_apps: Array<{
        id: string;
        name_ar: string;
        name: string;
        official_entity_id: string | null;
        url: string;
        is_active: boolean;
    }>;
    syrian_sites: Array<{
        id: number;
        slug: string;
        name: string;
        category: string | null;
        url: string;
        official_entity_id: string | null;
        track_in_gov_web: boolean;
        is_active: boolean;
    }>;
    gov_web_sites: Array<{
        id: string;
        slug: string;
        name_ar: string;
        category: string;
        url: string;
        official_entity_id: string | null;
        gov_app_id: string | null;
        syrian_site_id: number | null;
        latest_score: number | null;
        latest_health_status: string;
        is_active: boolean;
    }>;
    abroad_resources: Array<{
        id: number;
        slug: string;
        name_ar: string;
        kind: string;
        url: string;
        official_entity_id: string | null;
        is_active: boolean;
    }>;
    phonebook_entries: Array<{
        id: string;
        name_ar: string;
        category_id: string;
        source_url: string;
        is_active: boolean;
    }>;
}

export interface DirectoryParityAuditResult {
    summary: {
        duplicate_syrian_site_hosts: number;
        missing_gov_web_from_official: number;
        missing_gov_web_from_govapps: number;
        missing_gov_web_from_tracked_sites: number;
        unlinked_abroad_syrian_gov: number;
        orphaned_gov_web_links: number;
        legacy_syofficial_people_entities: number;
        unlinked_promise_speakers: number;
        unlinked_candidates: number;
    };
    duplicate_syrian_site_hosts: Array<{
        syrian_site_id: number;
        slug: string;
        name: string;
        url: string;
        canonical_host: string;
        matched_source: 'official_entity' | 'gov_app';
        matched_source_id: string;
        matched_name: string;
        matched_url: string;
    }>;
    missing_gov_web_from_official: Array<{
        official_entity_id: string;
        name_ar: string;
        category_id: string;
        url: string;
        canonical_host: string;
    }>;
    missing_gov_web_from_govapps: Array<{
        gov_app_id: string;
        name_ar: string;
        official_entity_id: string | null;
        url: string;
        canonical_host: string;
    }>;
    missing_gov_web_from_tracked_sites: Array<{
        syrian_site_id: number;
        slug: string;
        name: string;
        url: string;
        canonical_host: string;
        track_in_gov_web: boolean;
        is_gov_sy: boolean;
    }>;
    unlinked_abroad_syrian_gov: Array<{
        abroad_resource_id: number;
        slug: string;
        name_ar: string;
        kind: string;
        url: string;
        canonical_host: string;
        suggested_official_entity_id: string | null;
    }>;
    orphaned_gov_web_links: Array<{
        gov_web_site_id: string;
        slug: string;
        name_ar: string;
        url: string;
        link_type: 'official_entity' | 'gov_app' | 'syrian_site';
        linked_id: string;
        reason: 'missing' | 'inactive';
    }>;
    legacy_syofficial_people_entities: Array<{
        official_entity_id: string;
        name_ar: string;
        category_id: string;
        has_linked_official: boolean;
        linked_govt_official_id: string | null;
        linked_govt_official_slug: string | null;
    }>;
    unlinked_promise_speakers: Array<{
        promise_speaker_id: string;
        name: string;
        suggested_govt_official_id: string;
        suggested_govt_official_slug: string;
        suggested_govt_official_name_ar: string;
    }>;
    unlinked_candidates: Array<{
        candidate_id: string;
        poll_id: string;
        name: string;
        suggested_govt_official_id: string;
        suggested_govt_official_slug: string;
        suggested_govt_official_name_ar: string;
    }>;
}

export const directoryParityAdminApi = {
    async hostLookup(url: string): Promise<DirectoryHostLookupResult> {
        return (
            await api.get<ApiEnvelope<DirectoryHostLookupResult>>(`${API_V1}/admin/directories/host-lookup`, {
                params: { url },
            })
        ).data;
    },

    async parityAudit(): Promise<DirectoryParityAuditResult> {
        return (await api.get<ApiEnvelope<DirectoryParityAuditResult>>(`${API_V1}/admin/directories/parity-audit`)).data;
    },
};
