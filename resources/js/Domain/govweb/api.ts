import { api, API_V1, type ApiEnvelope, type ApiRequestConfig } from '@/Lib/api';
import type {
    GovWebCategory,
    GovWebHealthStatus,
    GovWebIndexPayload,
    GovWebRulesPayload,
    GovWebShowPayload,
} from './types';

export interface GovWebIndexFilters {
    category?: GovWebCategory | '';
    health?: GovWebHealthStatus | '';
    q?: string;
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
