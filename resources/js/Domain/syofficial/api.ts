import { API_V1 } from '@/Lib/api';
import { adminWrite } from '@/Lib/useJsonForm';

const ADMIN = `${API_V1}/admin/syofficial`;

export const syOfficialAdminApi = {
    categoriesEndpoint(): string {
        return `${ADMIN}/categories`;
    },

    categoryEndpoint(id: string): string {
        return `${ADMIN}/categories/${encodeURIComponent(id)}`;
    },

    reorderCategoriesEndpoint(): string {
        return `${ADMIN}/categories/reorder`;
    },

    entitiesEndpoint(): string {
        return `${ADMIN}/entities`;
    },

    entityEndpoint(id: string): string {
        return `${ADMIN}/entities/${encodeURIComponent(id)}`;
    },

    reorderEntitiesEndpoint(): string {
        return `${ADMIN}/entities/reorder`;
    },

    deleteCategory(id: string): Promise<boolean> {
        return adminWrite('delete', `${ADMIN}/categories/${encodeURIComponent(id)}`);
    },

    toggleCategory(id: string): Promise<boolean> {
        return adminWrite('patch', `${ADMIN}/categories/${encodeURIComponent(id)}/toggle`);
    },

    deleteEntity(id: string): Promise<boolean> {
        return adminWrite('delete', `${ADMIN}/entities/${encodeURIComponent(id)}`);
    },

    toggleEntity(id: string): Promise<boolean> {
        return adminWrite('patch', `${ADMIN}/entities/${encodeURIComponent(id)}/toggle`);
    },
};
