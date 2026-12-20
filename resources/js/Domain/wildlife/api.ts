import { api, API_V1, type ApiEnvelope } from '@/Lib/api';

export type WildlifeState = 'draft' | 'published' | 'hidden';

export interface WildlifeSummary {
    slug: string;
    name_ar: string | null;
    name_en: string | null;
    scientific: string | null;
    group: string | null;
    syria_status: string | null;
    iucn_category: string | null;
    state: WildlifeState;
    has_draft: boolean;
    version: number;
    position: number;
    url: string | null;
}

export interface WildlifeRecord {
    slug: string;
    nameAr: string;
    altNamesAr: string[];
    nameEn: string;
    scientific: string;
    subspecies?: string;
    group: string;
    iucn: { category: string; url: string };
    iucnNoteAr?: string;
    syriaStatus: string;
    statusNoteAr?: string;
    habitats: string[];
    governorates: string[];
    summaryAr: string;
    summarySources: number[];
    factsAr: Array<{ text: string; sources: number[] }>;
    threatsAr: Array<{ text: string; sources: number[] }>;
    image: {
        commonsFile: string;
        author: string;
        license: string;
        licenseUrl: string | null;
        captionAr: string;
        r2Key: string | null;
    };
    sources: Array<{ title: string; url: string }>;
    lastReviewed: string;
}

export interface WildlifeDetail extends WildlifeSummary {
    record: WildlifeRecord | null;
    draft: WildlifeRecord | null;
    draft_updated_by: string | null;
    draft_updated_at: string | null;
    published_by: string | null;
    published_at: string | null;
}

export interface WildlifeOptions {
    groups: string[];
    syria_statuses: Record<string, string>;
    iucn_categories: Record<string, string>;
    habitats: string[];
    governorates: Array<{ id: string; name_ar: string }>;
    photo_license_pattern: string;
    template: WildlifeRecord;
}

export interface WildlifeListFilters {
    state?: WildlifeState;
    has_draft?: boolean;
    group?: string;
    query?: string;
}

export const wildlifeAdminApi = {
    async list(filters: WildlifeListFilters = {}): Promise<WildlifeSummary[]> {
        const params: Record<string, string | boolean> = {};
        if (filters.state) params.state = filters.state;
        if (typeof filters.has_draft === 'boolean') params.has_draft = filters.has_draft;
        if (filters.group) params.group = filters.group;
        if (filters.query && filters.query.trim() !== '') params.query = filters.query.trim();

        return (await api.get<ApiEnvelope<WildlifeSummary[]>>(`${API_V1}/admin/wildlife/species`, { params })).data;
    },

    async show(slug: string): Promise<WildlifeDetail> {
        return (await api.get<ApiEnvelope<WildlifeDetail>>(`${API_V1}/admin/wildlife/species/${encodeURIComponent(slug)}`)).data;
    },

    async options(): Promise<WildlifeOptions> {
        return (await api.get<ApiEnvelope<WildlifeOptions>>(`${API_V1}/admin/wildlife/options`)).data;
    },

    async create(record: WildlifeRecord, afterSlug?: string | null): Promise<WildlifeDetail> {
        return (
            await api.post<ApiEnvelope<WildlifeDetail>>(`${API_V1}/admin/wildlife/species`, {
                record,
                after_slug: afterSlug ?? null,
            })
        ).data;
    },

    async updateDraft(slug: string, record: WildlifeRecord, expectedVersion: number): Promise<WildlifeDetail> {
        return (
            await api.put<ApiEnvelope<WildlifeDetail>>(
                `${API_V1}/admin/wildlife/species/${encodeURIComponent(slug)}/draft`,
                { record, expected_version: expectedVersion },
            )
        ).data;
    },

    async discardDraft(slug: string, expectedVersion: number): Promise<WildlifeDetail> {
        return (
            await api.delete<ApiEnvelope<WildlifeDetail>>(
                `${API_V1}/admin/wildlife/species/${encodeURIComponent(slug)}/draft`,
                { data: { expected_version: expectedVersion } },
            )
        ).data;
    },

    async publish(slug: string, expectedVersion: number): Promise<WildlifeDetail> {
        return (
            await api.post<ApiEnvelope<WildlifeDetail>>(
                `${API_V1}/admin/wildlife/species/${encodeURIComponent(slug)}/publish`,
                { expected_version: expectedVersion },
            )
        ).data;
    },

    async unpublish(slug: string, expectedVersion: number): Promise<WildlifeDetail> {
        return (
            await api.post<ApiEnvelope<WildlifeDetail>>(
                `${API_V1}/admin/wildlife/species/${encodeURIComponent(slug)}/unpublish`,
                { expected_version: expectedVersion },
            )
        ).data;
    },

    async move(slug: string, afterSlug: string | null, expectedVersion: number): Promise<WildlifeSummary> {
        return (
            await api.post<ApiEnvelope<WildlifeSummary>>(
                `${API_V1}/admin/wildlife/species/${encodeURIComponent(slug)}/move`,
                { after_slug: afterSlug, expected_version: expectedVersion },
            )
        ).data;
    },

    async remove(slug: string, expectedVersion: number): Promise<void> {
        await api.delete(`${API_V1}/admin/wildlife/species/${encodeURIComponent(slug)}`, {
            data: { expected_version: expectedVersion },
        });
    },
};
