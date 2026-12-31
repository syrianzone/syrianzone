import { API_V1 } from '@/Lib/api';
import { adminWrite } from '@/Lib/useJsonForm';

const ADMIN = `${API_V1}/admin/govapps`;

export const govAppsAdminApi = {
    appsEndpoint(): string {
        return ADMIN;
    },

    appEndpoint(id: string): string {
        return `${ADMIN}/${encodeURIComponent(id)}`;
    },

    reorderEndpoint(): string {
        return `${ADMIN}/reorder`;
    },

    deleteApp(id: string): Promise<boolean> {
        return adminWrite('delete', `${ADMIN}/${encodeURIComponent(id)}`);
    },

    toggleApp(id: string): Promise<boolean> {
        return adminWrite('patch', `${ADMIN}/${encodeURIComponent(id)}/toggle`);
    },

    restoreApp(id: string): Promise<boolean> {
        return adminWrite('post', `${ADMIN}/${encodeURIComponent(id)}/restore`);
    },

    saveApp(
        id: string | null,
        formData: FormData,
        callbacks?: {
            onSuccess?: () => void;
            onFieldErrors?: (errors: Record<string, string>) => void;
        },
    ): Promise<boolean> {
        return adminWrite('post', id ? `${ADMIN}/${encodeURIComponent(id)}` : ADMIN, formData, callbacks);
    },
};
