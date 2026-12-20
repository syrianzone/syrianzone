import { api as client, API_V1, type ApiEnvelope } from '@/Lib/api';
import type { paths } from '@/types/api.generated';
import type { TierKey } from './tiers';
import type {
  CandidateArchiveInput,
  CandidateInput,
  Poll,
  PollCandidate,
  PollDetails,
  PollGroup,
} from './types';

export type PollLeaderboardData = NonNullable<
  paths['/v1/polls/{slug}/leaderboard']['get']['responses'][200]['content']['application/json']['data']
>;

export type UploadedCandidateImage = NonNullable<
  paths['/v1/admin/assets/upload']['post']['responses'][201]['content']['application/json']['data']
>;
export interface RankingSubmission {
  pollSlug: string;
  deviceId: string;
  tiers: Record<TierKey, Array<{ candidateId: string; pos: number }>>;
}

/**
 * Poll resources. Everything the board, the admin editors and the dashboard
 * mutate goes through this one client. Every endpoint answers in the
 * envelope; the client hands callers the shapes they always had.
 */
export const pollsApi = {
  /** The public daily ranking from the tier board. */
  submit({ pollSlug, ...ballot }: RankingSubmission): Promise<void> {
    return client.post(`${API_V1}/polls/${encodeURIComponent(pollSlug)}/ballots`, ballot);
  },

  /** A poll with its categories and candidates (`data` + `included`). */
  async details(id: string): Promise<PollDetails> {
    const res = await client.get<ApiEnvelope<Poll, { groups: PollGroup[]; candidates: PollCandidate[] }>>(
      `${API_V1}/polls/${id}`,
      { params: { include_archived: 1 } },
    );
    return { poll: res.data, groups: res.included?.groups ?? [], candidates: res.included?.candidates ?? [] };
  },

  async create(input: { title: string; slug: string; timezone: string; is_active: boolean }): Promise<Poll> {
    return (await client.post<ApiEnvelope<Poll>>(`${API_V1}/admin/polls`, input)).data;
  },

  async update(id: string, input: { title: string; slug: string; is_active: boolean }): Promise<Poll> {
    return (await client.put<ApiEnvelope<Poll>>(`${API_V1}/admin/polls/${id}`, input)).data;
  },

  remove(id: string): Promise<void> {
    return client.delete(`${API_V1}/admin/polls/${id}`);
  },

  /** The public ranking; the page owns the shape because it renders it. */
  async leaderboard<T>(slug: string, status: string): Promise<T> {
    return (await client.get<ApiEnvelope<T>>(`${API_V1}/polls/${slug}/leaderboard`, { params: { status } })).data;
  },

  async createGroup(input: { poll_id: string; name: string }): Promise<PollGroup> {
    return (await client.post<ApiEnvelope<PollGroup>>(`${API_V1}/admin/polls/candidate-groups`, input)).data;
  },

  removeGroup(id: string): Promise<void> {
    return client.delete(`${API_V1}/admin/polls/candidate-groups/${id}`);
  },

  setDefaultGroup(id: string): Promise<void> {
    return client.post(`${API_V1}/admin/polls/candidate-groups/${id}/default`);
  },

  async setGroupActive(id: string, isActive: boolean): Promise<PollGroup> {
    return (await client.put<ApiEnvelope<PollGroup>>(`${API_V1}/admin/polls/candidate-groups/${id}`, { is_active: isActive })).data;
  },

  reorderGroups(groups: Array<{ id: string; sort_order: number }>): Promise<void> {
    return client.post(`${API_V1}/admin/polls/candidate-groups/reorder`, { groups });
  },

  createCandidate(input: CandidateInput): Promise<void> {
    return client.post(`${API_V1}/admin/polls/candidates`, input);
  },

  updateCandidate(id: string, input: CandidateInput): Promise<void> {
    return client.put(`${API_V1}/admin/polls/candidates/${id}`, input);
  },

  removeCandidate(id: string): Promise<void> {
    return client.delete(`${API_V1}/admin/polls/candidates/${id}`);
  },

  archiveCandidate(id: string, input: CandidateArchiveInput): Promise<void> {
    return client.patch(`${API_V1}/admin/polls/candidates/${id}/archive`, input);
  },

  restoreCandidate(id: string): Promise<void> {
    return client.patch(`${API_V1}/admin/polls/candidates/${id}/restore`);
  },

  /** Candidate images go to the shared asset store, not to a poll endpoint. */
  async uploadImage(file: File): Promise<{ url: string }> {
    const form = new FormData();
    form.append('file', file);
    form.append('folder', 'candidates');
    return (await client.post<ApiEnvelope<UploadedCandidateImage>>(`${API_V1}/admin/assets/upload`, form)).data;
  },
};
