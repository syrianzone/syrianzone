import { api, API_V1, type ApiEnvelope } from '@/Lib/api';

export interface AdminAbroadCountry {
    id: number;
    slug: string;
    iso2: string;
    name_ar: string;
    name_en: string;
    sort_order: number;
    is_active: boolean;
}

export interface AdminAbroadChannel {
    platform: string;
    url: string;
}

export interface AdminAbroadOfficialEntity {
    id: string;
    name_ar: string;
    name: string;
    category_id: string;
    socials: Record<string, string>;
}

export interface AdminAbroadResource {
    slug: string;
    country: string | null;
    country_name_ar: string | null;
    official_entity_id?: string | null;
    kind: string;
    name_ar: string;
    name_original: string | null;
    name_original_lang: string | null;
    publisher: string | null;
    url: string;
    languages: string[];
    topics: string[];
    description_ar: string;
    channels: AdminAbroadChannel[];
    stored_channels?: AdminAbroadChannel[];
    internal_path: string | null;
    sensitive: boolean;
    source_url: string;
    verified_at: string | null;
    verified_via: string;
    link_status: string | null;
    link_http_status: number | null;
    link_checked_at: string | null;
    sort_order: number;
    is_active: boolean;
}

export interface AbroadResourceWriteInput {
    slug?: string | null;
    country?: string | null;
    official_entity_id?: string | null;
    kind: string;
    name_ar: string;
    name_original?: string | null;
    name_original_lang?: string | null;
    publisher?: string | null;
    url: string;
    languages: string[];
    topics: string[];
    description_ar: string;
    channels?: AdminAbroadChannel[];
    internal_path?: string | null;
    sensitive?: boolean;
    source_url?: string | null;
    verified_at?: string | null;
    verified_via?: string | null;
    sort_order?: number;
    is_active?: boolean;
}

export interface AbroadCountryWriteInput {
    slug: string;
    iso2: string;
    name_ar: string;
    name_en: string;
    sort_order?: number;
    is_active?: boolean;
}

export const abroadAdminApi = {
    async createCountry(
        input: AbroadCountryWriteInput,
    ): Promise<{ country: AdminAbroadCountry; message: string }> {
        const res = await api.post<
            ApiEnvelope<AdminAbroadCountry, Record<string, never>, { message: string }>
        >(`${API_V1}/admin/abroad/countries`, input);

        return { country: res.data, message: res.meta?.message ?? 'تمت إضافة الدولة بنجاح' };
    },

    async createResource(
        input: AbroadResourceWriteInput,
    ): Promise<{ resource: AdminAbroadResource; message: string }> {
        const res = await api.post<
            ApiEnvelope<AdminAbroadResource, Record<string, never>, { message: string }>
        >(`${API_V1}/admin/abroad/resources`, input);

        return { resource: res.data, message: res.meta?.message ?? 'تم إضافة المصدر بنجاح' };
    },

    async updateResource(
        slug: string,
        input: Partial<AbroadResourceWriteInput>,
    ): Promise<{ resource: AdminAbroadResource; message: string }> {
        const res = await api.put<
            ApiEnvelope<AdminAbroadResource, Record<string, never>, { message: string }>
        >(`${API_V1}/admin/abroad/resources/${encodeURIComponent(slug)}`, input);

        return { resource: res.data, message: res.meta?.message ?? 'تم تحديث بيانات المصدر بنجاح' };
    },

    async toggleResource(
        slug: string,
        isActive?: boolean,
    ): Promise<{ resource: AdminAbroadResource; message: string }> {
        const res = await api.patch<
            ApiEnvelope<AdminAbroadResource, Record<string, never>, { message: string }>
        >(
            `${API_V1}/admin/abroad/resources/${encodeURIComponent(slug)}/toggle`,
            isActive === undefined ? {} : { is_active: isActive },
        );

        return { resource: res.data, message: res.meta?.message ?? '' };
    },
};
