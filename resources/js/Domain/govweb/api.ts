import { api, API_V1, type ApiEnvelope, type ApiRequestConfig } from '@/Lib/api';
import type {
    GovWebAuditDetail,
    GovWebCategory,
    GovWebHealthStatus,
    GovWebHistoryEntry,
    GovWebIndexPayload,
    GovWebRuleBreakdownItem,
    GovWebRulesPayload,
    GovWebShowPayload,
    GovWebSiteSummary,
} from './types';

export interface GovWebIndexFilters {
    category?: GovWebCategory | '';
    health?: GovWebHealthStatus | '';
    q?: string;
}

export interface GovWebAdminListFilters {
    category?: GovWebCategory | '';
    health_status?: GovWebHealthStatus | '';
    is_active?: boolean;
    q?: string;
}

export type GovWebManualCheckStatus = 'pass' | 'fail' | 'na';

export interface GovWebManualCheckEntry {
    status: GovWebManualCheckStatus;
    note_ar: string | null;
    verified_at: string | null;
    verified_by_id: number | null;
}

export interface GovWebManualCheckInput {
    rule_id: string;
    status: GovWebManualCheckStatus;
    note_ar?: string | null;
}

export interface GovWebAdminSiteDetail {
    site: GovWebSiteSummary;
    manual_checks: Record<string, GovWebManualCheckEntry>;
    latest_audit: GovWebAuditDetail | null;
    rule_breakdown: GovWebRuleBreakdownItem[];
    history: GovWebHistoryEntry[];
}

export interface GovWebUpsertPayload {
    slug?: string | null;
    name_ar?: string;
    name_en?: string | null;
    url?: string;
    category?: GovWebCategory;
    official_entity_id?: string | null;
    gov_app_id?: string | null;
    syrian_site_id?: number | null;
    ministry_slug?: string | null;
    is_active?: boolean;
    notes_ar?: string | null;
}

export interface GovWebSyncStats {
    created: number;
    updated: number;
    skipped: number;
    total: number;
}

export async function fetchGovWebIndex(
    filters: GovWebIndexFilters = {},
    options?: ApiRequestConfig,
): Promise<GovWebIndexPayload> {
    const params: Record<string, string> = {};
    if (filters.category) params.category = filters.category;
    if (filters.health) params.health = filters.health;
    if (filters.q && filters.q.trim() !== '') params.q = filters.q.trim();

    const response = await api.get<ApiEnvelope<GovWebIndexPayload>>(`${API_V1}/gov-web`, {
        ...options,
        params,
    });

    return response.data;
}

export async function fetchGovWebRules(options?: ApiRequestConfig): Promise<GovWebRulesPayload> {
    const response = await api.get<ApiEnvelope<GovWebRulesPayload>>(`${API_V1}/gov-web/rules`, options);
    return response.data;
}

export async function fetchGovWebSite(slug: string, options?: ApiRequestConfig): Promise<GovWebShowPayload> {
    const response = await api.get<ApiEnvelope<GovWebShowPayload>>(
        `${API_V1}/gov-web/${encodeURIComponent(slug)}`,
        options,
    );
    return response.data;
}

export const govWebAdminApi = {
    async list(filters: GovWebAdminListFilters = {}): Promise<GovWebSiteSummary[]> {
        const params: Record<string, string | boolean> = {};
        if (filters.category) params.category = filters.category;
        if (filters.health_status) params.health_status = filters.health_status;
        if (typeof filters.is_active === 'boolean') params.is_active = filters.is_active;
        if (filters.q && filters.q.trim() !== '') params.q = filters.q.trim();

        return (await api.get<ApiEnvelope<GovWebSiteSummary[]>>(`${API_V1}/admin/gov-web/sites`, { params })).data;
    },

    async show(slug: string): Promise<GovWebAdminSiteDetail> {
        return (await api.get<ApiEnvelope<GovWebAdminSiteDetail>>(`${API_V1}/admin/gov-web/sites/${encodeURIComponent(slug)}`)).data;
    },

    async upsert(payload: GovWebUpsertPayload): Promise<GovWebSiteSummary> {
        return (await api.post<ApiEnvelope<GovWebSiteSummary>>(`${API_V1}/admin/gov-web/sites`, payload)).data;
    },

    async updateManualChecks(
        slug: string,
        checks: GovWebManualCheckInput[],
        expectedUrl?: string | null,
    ): Promise<GovWebAdminSiteDetail> {
        return (
            await api.put<ApiEnvelope<GovWebAdminSiteDetail>>(
                `${API_V1}/admin/gov-web/sites/${encodeURIComponent(slug)}/manual-checks`,
                { checks, expected_url: expectedUrl ?? null },
            )
        ).data;
    },

    async sync(): Promise<GovWebSyncStats> {
        return (await api.post<ApiEnvelope<GovWebSyncStats>>(`${API_V1}/admin/gov-web/sync`)).data;
    },
};
