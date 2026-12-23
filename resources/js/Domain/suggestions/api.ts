import { api as client, API_V1, type ApiEnvelope } from '@/Lib/api';
import type { paths } from '@/types/api.generated';
import type {
    DirectorySuggestionCounts,
    DirectorySuggestionInput,
    DirectorySuggestionItem,
    DirectorySuggestionListResponse,
    IncomingSuggestionsOverview,
    SuggestionModule,
    SuggestionStatus,
} from './types';

export type SuggestionSubmitted = NonNullable<
    paths['/v1/suggestions/{module}']['post']['responses'][201]['content']['application/json']['data']
>;

export const suggestionsApi = {
    async overview(): Promise<IncomingSuggestionsOverview> {
        return (await client.get<ApiEnvelope<IncomingSuggestionsOverview>>(`${API_V1}/admin/suggestions/overview`)).data;
    },

    async submit(
        module: SuggestionModule,
        input: DirectorySuggestionInput,
    ): Promise<{ id: number; message: string }> {
        const res = await client.post<ApiEnvelope<SuggestionSubmitted, Record<string, never>, { message: string }>>(
            `${API_V1}/suggestions/${module}`,
            input,
        );

        return { id: res.data.id, message: res.meta?.message ?? '' };
    },

    /** The suggestions are `data` and the module's counts by status `meta.counts`. */
    async list(
        module: SuggestionModule,
        status: SuggestionStatus | 'all' = 'pending',
    ): Promise<DirectorySuggestionListResponse> {
        const res = await client.get<
            ApiEnvelope<DirectorySuggestionItem[], Record<string, never>, { counts: DirectorySuggestionCounts }>
        >(`${API_V1}/admin/${module}/suggestions?status=${encodeURIComponent(status)}`);

        return {
            suggestions: res.data,
            counts: res.meta?.counts ?? { pending: 0, accepted: 0, dismissed: 0, total: 0 },
        };
    },

    /** The reviewed suggestion is `data` and the confirmation `meta.message`. */
    async review(
        module: SuggestionModule,
        id: number,
        action: 'accept' | 'dismiss',
        resolutionNote?: string,
    ): Promise<{ suggestion: DirectorySuggestionItem; message: string }> {
        const res = await client.post<ApiEnvelope<DirectorySuggestionItem, Record<string, never>, { message: string }>>(
            `${API_V1}/admin/${module}/suggestions/${id}/${action}`,
            { resolution_note: resolutionNote?.trim() || null },
        );

        return { suggestion: res.data, message: res.meta?.message ?? '' };
    },
};
