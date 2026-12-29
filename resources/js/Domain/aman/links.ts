import { api, API_V1, type ApiEnvelope } from '@/Lib/api';

export const warningLabels = {
    suspicious: 'رابط مشبوه',
    phishing: 'رابط تصيّد',
    scam: 'رابط احتيالي',
    malware: 'رابط لبرمجيات ضارّة',
} as const;

export type WarningCategory = keyof typeof warningLabels;
export type LinkScope = 'url' | 'host';
export type LinkCaseStatus = 'pending' | 'published' | 'dismissed';

export interface AmanLinkResult {
    host: string;
    government_namespace: boolean;
    matches: {
        source: string;
        name: string;
        href: string;
        kind: 'account' | 'government' | 'website' | 'app' | 'resource' | 'reference' | 'project_repo' | 'project_site' | 'project_docs';
        match: 'exact' | 'host';
    }[];
    warning: { scope: LinkScope; category: WarningCategory; note: string | null; reviewed_at: string | null } | null;
}

export interface AmanLinkCase {
    id: number;
    scope: LinkScope;
    host: string;
    target: string;
    status: LinkCaseStatus;
    category: WarningCategory | null;
    report_count: number;
    host_pending_count: number;
    host_report_total: number;
    host_last_reported_at: string | null;
    report_note: string | null;
    public_note: string | null;
    review_reference: string | null;
    reviewed_at: string | null;
    created_at: string;
    last_reported_at: string | null;
}

const adminPath = `${API_V1}/admin/aman-links`;

export async function checkAmanLink(url: string, signal?: AbortSignal): Promise<AmanLinkResult> {
    return (await api.post<ApiEnvelope<AmanLinkResult>>(`${API_V1}/aman/links/check`, { url }, { signal })).data;
}

export function reportAmanLink(url: string, note: string) {
    return api.post<ApiEnvelope<{ received: boolean }>>(`${API_V1}/aman/links/report`, { url, note });
}

export function listAmanLinkCases(status: LinkCaseStatus, page: number, signal: AbortSignal, q = '') {
    return api.get<{ data: AmanLinkCase[]; meta: { has_more: boolean } }>(adminPath, { params: { status, page, ...(q ? { q } : {}) }, signal });
}

type WarningDetails = { category: WarningCategory; public_note: string; review_reference: string };

export function publishAmanWarning(link_url: string, scope: LinkScope, details: WarningDetails) {
    return api.post<ApiEnvelope<{ id: number; resolved_count: number }>>(adminPath, { link_url, scope, ...details });
}

export function reviewAmanLink(
    id: number,
    review:
        | ({ status: 'published'; scope?: LinkScope; apply_to_host?: boolean } & WarningDetails)
        | { status: 'dismissed'; apply_to_host?: boolean },
) {
    return api.put<ApiEnvelope<{ id: number; resolved_count: number }>>(`${adminPath}/${id}`, review);
}

export function deleteAmanLinkCase(id: number) {
    return api.delete<ApiEnvelope<{ deleted: boolean }>>(`${adminPath}/${id}`);
}
