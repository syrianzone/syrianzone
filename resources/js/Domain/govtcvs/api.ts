import { api as client, API_V1, type ApiEnvelope, type ApiRequestConfig } from '@/Lib/api';
import type { GovtOfficialSelectOption } from '@/Components/admin/GovtOfficialSelect';
import type {
    GovtCvEntryItem,
    GovtCvsDirectoryIncluded,
    GovtCvsDirectoryMeta,
    GovtEvidenceItem,
    GovtMovementItem,
    GovtOfficeSlotItem,
    GovtOfficialPayload,
    GovtOfficialSummary,
    GovtOfficialDetail,
    GovtTenureItem,
    UpdateGovtOfficialPayload,
} from './types';

/** A write to a record that belongs to an official: the official comes back refreshed. */
type WithOfficial<T> = ApiEnvelope<T, { official: GovtOfficialDetail }>;

/** The official an official endpoint returned. */
export function officialOf(res: ApiEnvelope<GovtOfficialDetail> | undefined): GovtOfficialDetail | undefined {
    return res?.data ?? undefined;
}

/** The refreshed official a write to one of its records returned. */
export function refreshedOfficialOf(res: WithOfficial<unknown> | undefined): GovtOfficialDetail | undefined {
    return res?.included?.official ?? undefined;
}

/** The portrait URL an upload returned. */
export function portraitUrlOf(res: ApiEnvelope<GovtOfficialDetail> | undefined): string {
    return officialOf(res)?.portrait_url ?? '';
}

/**
 * The Government CVs (`السير الذاتية للمسؤولين`) API client.
 * All public and admin `/api/v1/govtcvs...` and `/api/v1/admin/govtcvs...` calls
 * go through here so no page or component ever spells an API path directly.
 */

const PUBLIC = `${API_V1}/govtcvs`;
const ADMIN = `${API_V1}/admin/govtcvs`;

export const govtCvsApi = {
    // Public endpoints
    list(params?: Record<string, unknown>, options?: ApiRequestConfig): Promise<
        ApiEnvelope<GovtOfficialSummary[], GovtCvsDirectoryIncluded, GovtCvsDirectoryMeta>
    > {
        return client.get(PUBLIC, { ...options, params });
    },

    movements(params?: Record<string, unknown>, options?: ApiRequestConfig): Promise<
        ApiEnvelope<GovtMovementItem[], GovtCvsDirectoryIncluded, GovtCvsDirectoryMeta>
    > {
        return client.get(`${PUBLIC}/movements`, { ...options, params });
    },

    show(slug: string, options?: ApiRequestConfig): Promise<ApiEnvelope<GovtOfficialDetail>> {
        return client.get(`${PUBLIC}/${encodeURIComponent(slug)}`, options);
    },

    // Admin Official CRUD
    createOfficial(input: GovtOfficialPayload): Promise<ApiEnvelope<GovtOfficialDetail>> {
        return client.post(`${ADMIN}/officials`, input);
    },

    updateOfficial(id: string, input: UpdateGovtOfficialPayload): Promise<ApiEnvelope<GovtOfficialDetail>> {
        return client.put(`${ADMIN}/officials/${encodeURIComponent(id)}`, input);
    },

    deleteOfficial(id: string): Promise<ApiEnvelope<null>> {
        return client.delete(`${ADMIN}/officials/${encodeURIComponent(id)}`);
    },

    publishOfficial(
        id: string,
        publishStatus: 'draft' | 'published' | 'archived',
    ): Promise<ApiEnvelope<GovtOfficialDetail>> {
        if (publishStatus === 'archived') {
            return client.patch(`${ADMIN}/officials/${encodeURIComponent(id)}/archive`);
        }
        return client.patch(`${ADMIN}/officials/${encodeURIComponent(id)}/publish`, {
            publish_status: publishStatus,
        });
    },

    uploadPortrait(file: File, officialId?: string | null): Promise<ApiEnvelope<GovtOfficialDetail>> {
        const form = new FormData();
        form.append('image', file);
        if (officialId) {
            form.append('official_id', officialId);
            return client.post(`${ADMIN}/officials/${encodeURIComponent(officialId)}/portrait`, form);
        }
        return Promise.reject(new Error('يرجى حفظ ملف المسؤول أولاً قبل رفع الصورة الشخصية.'));
    },

    // Admin Tenures CRUD
    createTenure(officialId: string, input: unknown): Promise<WithOfficial<GovtTenureItem>> {
        return client.post(`${ADMIN}/officials/${encodeURIComponent(officialId)}/tenures`, input);
    },

    updateTenure(tenureId: string, input: unknown): Promise<WithOfficial<GovtTenureItem>> {
        return client.put(`${ADMIN}/tenures/${encodeURIComponent(tenureId)}`, input);
    },

    deleteTenure(tenureId: string): Promise<WithOfficial<null>> {
        return client.delete(`${ADMIN}/tenures/${encodeURIComponent(tenureId)}`);
    },

    // Admin CV Entries CRUD & Reorder
    createCvEntry(officialId: string, input: unknown): Promise<WithOfficial<GovtCvEntryItem>> {
        return client.post(`${ADMIN}/officials/${encodeURIComponent(officialId)}/cv-entries`, input);
    },

    updateCvEntry(entryId: string, input: unknown): Promise<WithOfficial<GovtCvEntryItem>> {
        return client.put(`${ADMIN}/cv-entries/${encodeURIComponent(entryId)}`, input);
    },

    deleteCvEntry(entryId: string): Promise<WithOfficial<null>> {
        return client.delete(`${ADMIN}/cv-entries/${encodeURIComponent(entryId)}`);
    },

    reorderCvEntries(officialId: string, ids: string[]): Promise<ApiEnvelope<GovtOfficialDetail>> {
        return client.post(`${ADMIN}/officials/${encodeURIComponent(officialId)}/cv-entries/reorder`, {
            ids,
            orders: ids.map((id, index) => ({ id, order_column: index + 1, sort_order: index + 1 })),
        });
    },

    reorderCvEntriesEndpoint(officialId: string): string {
        return `${ADMIN}/officials/${encodeURIComponent(officialId)}/cv-entries/reorder`;
    },

    // Admin Evidence Links
    createEvidence(officialId: string, input: unknown): Promise<WithOfficial<GovtEvidenceItem>> {
        return client.post(`${ADMIN}/officials/${encodeURIComponent(officialId)}/evidence`, input);
    },

    updateEvidence(evidenceId: string, input: unknown): Promise<WithOfficial<GovtEvidenceItem>> {
        return client.put(`${ADMIN}/evidence/${encodeURIComponent(evidenceId)}`, input);
    },

    deleteEvidence(evidenceId: string): Promise<WithOfficial<null>> {
        return client.delete(`${ADMIN}/evidence/${encodeURIComponent(evidenceId)}`);
    },

    // Admin Office Slots CRUD
    saveSlot(id: string | null, input: unknown): Promise<ApiEnvelope<GovtOfficeSlotItem>> {
        return id
            ? client.put(`${ADMIN}/slots/${encodeURIComponent(id)}`, input)
            : client.post(`${ADMIN}/slots`, input);
    },

    deleteSlot(id: string): Promise<ApiEnvelope<null>> {
        return client.delete(`${ADMIN}/slots/${encodeURIComponent(id)}`);
    },
};

let cachedOfficialOptionsPromise: Promise<GovtOfficialSelectOption[]> | null = null;

/**
 * Shared loader for `<GovtOfficialSelect>` across admin modules (House, Polls,
 * Promises). Uses the public published directory endpoint so any admin module
 * moderator can link `govt_official_id` without needing `govtcvs.*` capabilities.
 */
export function loadGovtOfficialOptions(): Promise<GovtOfficialSelectOption[]> {
    if (!cachedOfficialOptionsPromise) {
        cachedOfficialOptionsPromise = govtCvsApi
            .list()
            .then((res) =>
                (res.data ?? []).map((official) => ({
                    id: official.id,
                    name_ar: official.display_name_ar || official.full_name_ar,
                    name_en: official.full_name_en ?? null,
                    role_title_ar: official.active_tenure?.role_title_ar ?? null,
                })),
            )
            .catch((err) => {
                cachedOfficialOptionsPromise = null;
                throw err;
            });
    }

    return cachedOfficialOptionsPromise;
}
