import { api, API_V1, type ApiEnvelope } from '@/Lib/api';
import type { CodexProject, CodexProjectInput } from './types';

type MessageEnvelope<T> = ApiEnvelope<T, Record<string, never>, { message?: string }>;

export const codexAdminApi = {
    async listProjects(params?: { q?: string; category?: string; status?: string }): Promise<CodexProject[]> {
        const res = await api.get<ApiEnvelope<CodexProject[]>>(`${API_V1}/admin/codex/projects`, { params });
        return res.data;
    },

    async createProject(input: CodexProjectInput): Promise<{ project: CodexProject; message?: string }> {
        const res = await api.post<MessageEnvelope<CodexProject>>(`${API_V1}/admin/codex/projects`, input);
        return { project: res.data, message: res.meta?.message };
    },

    async updateProject(id: number, input: Partial<CodexProjectInput>): Promise<{ project: CodexProject; message?: string }> {
        const res = await api.put<MessageEnvelope<CodexProject>>(`${API_V1}/admin/codex/projects/${id}`, input);
        return { project: res.data, message: res.meta?.message };
    },

    async toggleProject(id: number): Promise<{ project: CodexProject; message?: string }> {
        const res = await api.patch<MessageEnvelope<CodexProject>>(`${API_V1}/admin/codex/projects/${id}/toggle`);
        return { project: res.data, message: res.meta?.message };
    },

    async deleteProject(id: number): Promise<{ message?: string }> {
        const res = await api.delete<MessageEnvelope<null>>(`${API_V1}/admin/codex/projects/${id}`);
        return { message: res.meta?.message };
    },
};
