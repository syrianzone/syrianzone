import { api, API_V1, type ApiEnvelope } from '@/Lib/api';
import type { paths } from '@/types/api.generated';

export interface AdminJob {
    slug: string;
    /** `sync` rows are copied from an official page every day; `manual` ones are an editor's. */
    origin: 'sync' | 'manual';
    source_key: string | null;
    title: string;
    organization: string;
    org_type: string;
    unit: string | null;
    field: string;
    employment_type: string | null;
    governorate: string | null;
    place: string | null;
    country: string | null;
    is_remote: boolean;
    url: string;
    posted_at: string | null;
    deadline: string | null;
    status: 'open' | 'closed';
    /** Open and not past its deadline. */
    is_open: boolean;
    is_active: boolean;
    last_seen_at: string | null;
}

export interface AdminJobSource {
    key: string;
    organization: string;
    page_url: string;
    checked_at: string | null;
    succeeded_at: string | null;
    open_count: number;
    error: string | null;
}

export interface JobWriteInput {
    title: string;
    organization: string;
    org_type: string;
    unit?: string | null;
    field: string;
    employment_type?: string | null;
    governorate?: string | null;
    place?: string | null;
    country?: string | null;
    is_remote?: boolean;
    url: string;
    deadline?: string | null;
    is_active?: boolean;
    status?: 'open' | 'closed';
}

export type AdminJobResponse = NonNullable<
    paths['/v1/admin/jobs']['post']['responses'][201]['content']['application/json']['data']
>;

type WriteEnvelope = ApiEnvelope<AdminJobResponse, Record<string, never>, { message: string }>;

const BASE = `${API_V1}/admin/jobs`;

export const jobsAdminApi = {
    async create(input: JobWriteInput): Promise<string> {
        const res = await api.post<WriteEnvelope>(BASE, input);
        return res.meta?.message ?? 'تمت إضافة الوظيفة بنجاح';
    },

    async update(slug: string, input: Partial<JobWriteInput>): Promise<string> {
        const res = await api.put<WriteEnvelope>(`${BASE}/${encodeURIComponent(slug)}`, input);
        return res.meta?.message ?? 'تم تحديث الوظيفة بنجاح';
    },

    async toggle(slug: string, isActive: boolean): Promise<string> {
        const res = await api.patch<WriteEnvelope>(`${BASE}/${encodeURIComponent(slug)}/toggle`, { is_active: isActive });
        return res.meta?.message ?? 'تم التحديث بنجاح';
    },
};
