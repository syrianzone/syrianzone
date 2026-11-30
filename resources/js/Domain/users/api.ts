import { api, API_V1, type ApiEnvelope } from '@/Lib/api';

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

export interface ToggleBanResponse {
    is_banned: boolean;
    message?: string;
}

type Confirmed = { message: string };

/**
 * A write's answer on the wire: the envelope (`data`, `meta.message`), or the
 * flat keys the previous release sends during a deploy (ADR-0003).
 */
type Wire<T, Flat> = Partial<ApiEnvelope<T, Record<string, never>, Confirmed>> & Partial<Flat & Confirmed>;

type UserWire = Wire<AdminUserRecord, { user: AdminUserRecord }>;
type BanWire = Wire<{ id: number; is_banned: boolean }, { is_banned: boolean }>;

const messageOf = (res: Wire<unknown, object>): string | undefined => res.meta?.message ?? res.message;

const userWritten = (res: UserWire): UserMutationResponse => ({
    user: (res.data ?? res.user) as AdminUserRecord,
    message: messageOf(res),
});

export const usersAdminApi = {
    async create(payload: CreateUserPayload): Promise<UserMutationResponse> {
        return userWritten(await api.post<UserWire>(BASE, payload));
    },

    async update(id: number, payload: UpdateUserPayload): Promise<UserMutationResponse> {
        return userWritten(await api.put<UserWire>(`${BASE}/${id}`, payload));
    },

    async remove(id: number): Promise<DeleteUserResponse> {
        return { message: messageOf(await api.delete<Wire<null, object>>(`${BASE}/${id}`)) };
    },

    async restore(id: number): Promise<UserMutationResponse> {
        return userWritten(await api.post<UserWire>(`${BASE}/${id}/restore`));
    },

    async setBanned(id: number, banned: boolean): Promise<ToggleBanResponse> {
        const res = await api.patch<BanWire>(`${BASE}/${id}/ban`, { banned });
        return { is_banned: res.data?.is_banned ?? res.is_banned ?? banned, message: messageOf(res) };
    },
};
