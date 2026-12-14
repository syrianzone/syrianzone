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
