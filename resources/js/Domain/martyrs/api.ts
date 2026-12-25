import { api, API_V1, type ApiEnvelope } from '@/Lib/api';
import type { paths } from '@/types/api.generated';
import type { AddedMartyr } from './martyrs';

export interface AdminMartyr extends AddedMartyr {
    is_active: boolean;
}

type AdminMartyrResponse = NonNullable<
    paths['/v1/admin/martyrs/{slug}']['put']['responses'][200]['content']['application/json']['data']
>;

export const martyrsAdminApi = {
    async update(slug: string, input: Partial<Omit<AdminMartyr, 'slug'>>): Promise<string> {
        const res = await api.put<ApiEnvelope<AdminMartyrResponse, Record<string, never>, { message: string }>>(
            `${API_V1}/admin/martyrs/${encodeURIComponent(slug)}`,
            input,
        );
        return res.meta?.message ?? 'تم الحفظ بنجاح';
    },
};
