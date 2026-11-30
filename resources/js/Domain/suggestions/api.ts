import { api as client, API_V1, dataOf, type ApiEnvelope } from '@/Lib/api';
import type {
    DirectorySuggestionCounts,
    DirectorySuggestionInput,
    DirectorySuggestionItem,
    DirectorySuggestionListResponse,
    IncomingSuggestionsOverview,
    SuggestionModule,
    SuggestionStatus,
} from './types';

export const suggestionsApi = {
    // dataOf: the previous release answers the bare overview during a deploy (ADR-0003).
    async overview(): Promise<IncomingSuggestionsOverview> {
        return dataOf(
            await client.get<ApiEnvelope<IncomingSuggestionsOverview> | IncomingSuggestionsOverview>(
                `${API_V1}/admin/suggestions/overview`,
            ),
        );
    },

    submit(
        module: SuggestionModule,
        input: DirectorySuggestionInput,
    ): Promise<{ id: number; message: string }> {
        // The flat `id` and `message` are the previous release's body,
        // answered during a deploy (ADR-0003).
        type Flat = { id: number; message: string };
        return client
            .post<Partial<ApiEnvelope<{ id: number }, Record<string, never>, { message: string }>> & Partial<Flat>>(
                `${API_V1}/suggestions/${module}`,
                input,
            )
            .then((res) => ({
                id: res.data?.id ?? res.id ?? 0,
                message: res.meta?.message ?? res.message ?? '',
            }));
    },

    list(
        module: SuggestionModule,
        status: SuggestionStatus | 'all' = 'pending',
    ): Promise<DirectorySuggestionListResponse> {
        // The suggestions are `data` and the counts `meta.counts`. The flat
        // `suggestions` and `counts` are the previous release's body,
        // answered during a deploy (ADR-0003).
        return client
            .get<
                Partial<ApiEnvelope<DirectorySuggestionItem[], Record<string, never>, { counts: DirectorySuggestionCounts }>> &
                    Partial<DirectorySuggestionListResponse>
            >(`${API_V1}/admin/${module}/suggestions?status=${encodeURIComponent(status)}`)
            .then((res) => ({
                suggestions: res.data ?? res.suggestions ?? [],
                counts: res.meta?.counts ?? res.counts ?? { pending: 0, accepted: 0, dismissed: 0, total: 0 },
            }));
    },

    review(
        module: SuggestionModule,
        id: number,
        action: 'accept' | 'dismiss',
        resolutionNote?: string,
    ): Promise<{ suggestion: DirectorySuggestionItem; message: string }> {
        // The reviewed suggestion is `data` and the confirmation
        // `meta.message`; the flat keys are the previous release's body.
        type Flat = { suggestion: DirectorySuggestionItem; message: string };
        return client
            .post<Partial<ApiEnvelope<DirectorySuggestionItem, Record<string, never>, { message: string }>> & Partial<Flat>>(
                `${API_V1}/admin/${module}/suggestions/${id}/${action}`,
                { resolution_note: resolutionNote?.trim() || null },
            )
            .then((res) => ({
                suggestion: (res.data ?? res.suggestion) as DirectorySuggestionItem,
                message: res.meta?.message ?? res.message ?? '',
            }));
    },
};
