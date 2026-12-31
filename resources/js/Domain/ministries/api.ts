import { api, API_V1, type ApiEnvelope } from '@/Lib/api';

export interface MinistryOption {
    slug: string;
    name_ar: string;
    name_en: string;
    kind: string;
    status: string;
    subordinate_bodies_count: number;
}

export type MinistrySubordinateBodyKind =
    | 'directorate'
    | 'agency'
    | 'authority'
    | 'commission'
    | 'company'
    | 'committee'
    | 'institute'
    | 'other';

export interface MinistrySubordinateBody {
    id: string;
    ministry_slug: string;
    slug: string;
    name_ar: string;
    name_en: string | null;
    kind: MinistrySubordinateBodyKind;
    description_ar: string | null;
    official_entity_id: string | null;
    syofficial_url: string | null;
    website: string | null;
    head_official_id: string | null;
    head_name_ar: string | null;
    head_title_ar: string | null;
    head_govtcvs_slug: string | null;
    head_govtcvs_url: string | null;
    source_url: string | null;
    first_seen_at: string | null;
    last_seen_at: string | null;
    sort_order: number;
    is_active: boolean;
}

export interface MinistryLeadershipMember {
    name_ar?: string | null;
    role_title_ar?: string | null;
    tier?: string | null;
    tier_label_ar?: string | null;
    govtcvs_slug?: string | null;
    govtcvs_url?: string | null;
    [key: string]: string | number | boolean | null | undefined;
}

export interface MinistryLeadershipTier {
    tier: string;
    tier_label_ar: string;
    members: MinistryLeadershipMember[];
}

export interface MinistryHierarchyPayload {
    ministry: {
        slug: string;
        name_ar: string;
        name_en: string;
        kind: string;
        status: string;
    };
    leadership_tiers: MinistryLeadershipTier[];
    subordinate_bodies: MinistrySubordinateBody[];
    stats: {
        leadership_count: number;
        subordinate_bodies_count: number;
        active_subordinate_bodies_count: number;
    };
}

export interface SaveMinistryBodyPayload {
    body_id?: string | null;
    ministry_slug?: string | null;
    slug?: string | null;
    name_ar?: string | null;
    name_en?: string | null;
    kind?: MinistrySubordinateBodyKind;
    description_ar?: string | null;
    official_entity_id?: string | null;
    head_official_id?: string | null;
    head_name_ar?: string | null;
    head_title_ar?: string | null;
    source_url?: string | null;
    first_seen_at?: string | null;
    last_seen_at?: string | null;
    sort_order?: number | null;
    is_active?: boolean;
}

export const ministriesAdminApi = {
    async getHierarchy(ministrySlug: string, includeInactive = true): Promise<MinistryHierarchyPayload> {
        return (
            await api.get<ApiEnvelope<MinistryHierarchyPayload>>(`${API_V1}/admin/ministries/hierarchy`, {
                params: {
                    ministry_slug: ministrySlug,
                    include_inactive: includeInactive ? 1 : 0,
                },
            })
        ).data;
    },

    async saveBody(payload: SaveMinistryBodyPayload): Promise<MinistrySubordinateBody> {
        return (await api.post<ApiEnvelope<MinistrySubordinateBody>>(`${API_V1}/admin/ministries/bodies`, payload)).data;
    },

    async deleteBody(bodyId: string): Promise<MinistrySubordinateBody> {
        return (
            await api.delete<ApiEnvelope<MinistrySubordinateBody>>(
                `${API_V1}/admin/ministries/bodies/${encodeURIComponent(bodyId)}`,
            )
        ).data;
    },
};
