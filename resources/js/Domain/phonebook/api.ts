import { API_V1 } from '@/Lib/api';
import { adminWrite } from '@/Lib/useJsonForm';
import type { PhonebookEntryPayload } from './types';

const ADMIN = `${API_V1}/admin/phonebook`;

export const phonebookAdminApi = {
    categoriesEndpoint(): string {
        return `${ADMIN}/categories`;
    },

    reorderCategoriesEndpoint(): string {
        return `${ADMIN}/categories/reorder`;
    },

    reorderEntriesEndpoint(): string {
        return `${ADMIN}/entries/reorder`;
    },

    deleteCategory(
        id: string,
        callbacks?: { onSuccess?: () => void },
    ): Promise<boolean> {
        return adminWrite('delete', `${ADMIN}/categories/${encodeURIComponent(id)}`, undefined, callbacks);
    },

    toggleCategory(id: string): Promise<boolean> {
        return adminWrite('patch', `${ADMIN}/categories/${encodeURIComponent(id)}/toggle`);
    },

    saveEntry(
        id: string | null,
        payload: PhonebookEntryPayload,
        callbacks?: {
            onSuccess?: () => void;
            onFieldErrors?: (errors: Record<string, string>) => void;
        },
    ): Promise<boolean> {
        return adminWrite(
            id ? 'put' : 'post',
            id ? `${ADMIN}/entries/${encodeURIComponent(id)}` : `${ADMIN}/entries`,
            payload,
            callbacks,
        );
    },

    toggleEntry(id: string): Promise<boolean> {
        return adminWrite('patch', `${ADMIN}/entries/${encodeURIComponent(id)}/toggle`);
    },

    deleteEntry(id: string): Promise<boolean> {
        return adminWrite('delete', `${ADMIN}/entries/${encodeURIComponent(id)}`);
    },
};
