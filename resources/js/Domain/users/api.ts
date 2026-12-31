import { api, API_V1, type ApiEnvelope } from '@/Lib/api';
import type { paths } from '@/types/api.generated';

const BASE = `${API_V1}/admin/users`;

export type UserRoleOption = 'superadmin' | 'user';

export interface AdminUserRecord {
    id: number;
    name: string;
    email: string;
    role: string;
    is_banned: boolean;
    avatar_url: string | null;
    permissions: string[];
    effective_permissions: string[];
    permission_scopes: Record<string, string[]> | null;
    transit_scope: string[];
    created_at: string | null;
    deleted_at: string | null;
}

export interface CreateUserPayload {
    name: string;
    email: string;
    password: string;
    role: UserRoleOption;
    is_banned: boolean;
    permissions: string[];
    transit_scope: string[];
}

export interface UpdateUserPayload {
    name: string;
    email: string;
    password?: string;
    role: UserRoleOption;
    is_banned: boolean;
    permissions: string[];
    transit_scope: string[];
}

/** A user write, as the page reads it: the account and the server's confirmation. */
export interface UserMutationResponse {
    user: AdminUserRecord;
    message?: string;
}

export interface DeleteUserResponse {
    message?: string;
}

export type ToggleBanData = NonNullable<
    paths['/v1/admin/users/{id}/ban']['patch']['responses'][200]['content']['application/json']['data']
>;

export interface ToggleBanResponse {
    is_banned: boolean;
    message?: string;
}

/** A write's answer on the wire: the record as `data`, the confirmation as `meta.message`. */
type Written<T> = ApiEnvelope<T, Record<string, never>, { message: string }>;

const userWritten = (res: Written<AdminUserRecord>): UserMutationResponse => ({
    user: res.data,
    message: res.meta?.message,
});

export const usersAdminApi = {
    async create(payload: CreateUserPayload): Promise<UserMutationResponse> {
        return userWritten(await api.post<Written<AdminUserRecord>>(BASE, payload));
    },

    async update(id: number, payload: UpdateUserPayload): Promise<UserMutationResponse> {
        return userWritten(await api.put<Written<AdminUserRecord>>(`${BASE}/${id}`, payload));
    },

    async remove(id: number): Promise<DeleteUserResponse> {
        return { message: (await api.delete<Written<null>>(`${BASE}/${id}`)).meta?.message };
    },

    async restore(id: number): Promise<UserMutationResponse> {
        return userWritten(await api.post<Written<AdminUserRecord>>(`${BASE}/${id}/restore`));
    },

    async setBanned(id: number, banned: boolean): Promise<ToggleBanResponse> {
        const res = await api.patch<Written<ToggleBanData>>(`${BASE}/${id}/ban`, { banned });
        return { is_banned: res.data.is_banned, message: res.meta?.message };
    },
};
