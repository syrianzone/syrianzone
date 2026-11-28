import { api as client, API_V1, type ApiEnvelope } from '@/Lib/api';

/**
 * The promises resource: the public vote/report/suggest endpoints and the admin
 * editor, queue and directory lists. One client per resource, so no page spells
 * an `/api/v1/promises...` path.
 */

const PUBLIC = `${API_V1}/promises`;
const ADMIN = `${API_V1}/admin/promises`;

/**
 * The keys the admin responses had before the envelope. The server still
 * sends them for one release, and during a blue/green switch a page loaded
 * from the new release can briefly be answered by the previous one, which
 * sends only these. Remove with the legacy keys (expand, then contract).
 */
type PreEnvelope<T> = { promise?: T; url?: string };

/** The promise an admin promise endpoint returned (envelope first, then the old key). */
export function promiseOf<T>(res: ApiEnvelope<T> | undefined): T | undefined {
  return res?.data ?? (res as PreEnvelope<T> | undefined)?.promise;
}

/** A vote's new tally. */
export function votesOf(res: ApiEnvelope<PromiseVoteCounts> | undefined): PromiseVoteCounts | undefined {
  return res?.data ?? (res as { votes?: PromiseVoteCounts } | undefined)?.votes;
}

/** The thank-you message a visitor submission returned. */
export function messageOf(res: ApiEnvelope<null, Record<string, never>, { message?: string }> | undefined): string | undefined {
  return res?.meta?.message ?? (res as { message?: string } | undefined)?.message;
}

/** The URL an image upload returned. */
export function uploadedUrlOf(res: ApiEnvelope<{ url: string }> | undefined): string {
  return res?.data?.url ?? (res as PreEnvelope<unknown> | undefined)?.url ?? '';
}

export interface PromiseVoteCounts {
  yes: number;
  no: number;
}

export const promisesApi = {
  vote(number: number, believes: boolean, deviceId: string | null): Promise<ApiEnvelope<PromiseVoteCounts>> {
    return client.post(`${PUBLIC}/${number}/vote`, { believes, device_id: deviceId });
  },

  report(
    number: number,
    input: { kind: string; body: string; source_url: string | null },
  ): Promise<ApiEnvelope<null, Record<string, never>, { message?: string }>> {
    return client.post(`${PUBLIC}/${number}/reports`, input);
  },

  suggest(input: unknown): Promise<ApiEnvelope<null, Record<string, never>, { message?: string }>> {
    return client.post(PUBLIC, input);
  },

  create<T = unknown>(input: unknown): Promise<ApiEnvelope<T>> {
    return client.post(ADMIN, input);
  },

  save<T = unknown>(id: string, input: unknown): Promise<ApiEnvelope<T>> {
    return client.put(`${ADMIN}/${id}`, input);
  },

  remove(id: string): Promise<void> {
    return client.delete(`${ADMIN}/${id}`);
  },

  /** `publish`, `unpublish` and `reject` share one route shape. */
  moderate<T = unknown>(id: string, action: 'publish' | 'unpublish' | 'reject'): Promise<ApiEnvelope<T>> {
    return client.post(`${ADMIN}/${id}/${action}`);
  },

  changeStatus<T = unknown>(id: string, input: unknown): Promise<ApiEnvelope<T>> {
    return client.post(`${ADMIN}/${id}/status`, input);
  },

  undoStatusChange<T = unknown>(id: string, updateId: number): Promise<ApiEnvelope<T>> {
    return client.delete(`${ADMIN}/${id}/status/${updateId}`);
  },

  reschedule<T = unknown>(id: string, input: unknown): Promise<ApiEnvelope<T>> {
    return client.post(`${ADMIN}/${id}/reschedule`, input);
  },

  addUpdate<T = unknown>(id: string, input: unknown): Promise<ApiEnvelope<T>> {
    return client.post(`${ADMIN}/${id}/updates`, input);
  },

  removeUpdate<T = unknown>(id: string, updateId: number): Promise<ApiEnvelope<T>> {
    return client.delete(`${ADMIN}/${id}/updates/${updateId}`);
  },

  /**
   * Source screenshots and speaker photos share one handler but not one route:
   * the speaker route is guarded by `promises.speakers`, the source one by
   * `promises.edit`, so each editor keeps its own guard.
   */
  uploadImage(file: File, kind: 'speaker' | 'source' = 'source'): Promise<ApiEnvelope<{ url: string }>> {
    const form = new FormData();
    form.append('image', file);
    form.append('kind', kind);
    return client.post(kind === 'speaker' ? `${ADMIN}/speakers/upload-image` : `${ADMIN}/upload-image`, form);
  },

  saveSector(id: string | null, input: { label: string; icon: string | null }): Promise<unknown> {
    return id ? client.put(`${ADMIN}/sectors/${id}`, input) : client.post(`${ADMIN}/sectors`, input);
  },

  toggleSector(id: string): Promise<unknown> {
    return client.patch(`${ADMIN}/sectors/${id}/toggle`);
  },

  reorderSectors(ids: string[]): Promise<unknown> {
    return client.post(`${ADMIN}/sectors/reorder`, { ids });
  },

  removeSector(id: string): Promise<void> {
    return client.delete(`${ADMIN}/sectors/${id}`);
  },

  addSpeakerByRef(ref: string): Promise<unknown> {
    return client.post(`${ADMIN}/speakers`, { ref });
  },

  saveSpeaker(id: string | null, input: unknown): Promise<unknown> {
    return id ? client.put(`${ADMIN}/speakers/${id}`, input) : client.post(`${ADMIN}/speakers`, input);
  },

  removeSpeaker(id: string): Promise<void> {
    return client.delete(`${ADMIN}/speakers/${id}`);
  },

  reviewSpeaker(id: string, action: 'approve' | 'reject'): Promise<unknown> {
    return client.post(`${ADMIN}/speakers/${id}/${action}`);
  },

  reviewReport(id: number, action: 'accept' | 'dismiss'): Promise<unknown> {
    return client.post(`${ADMIN}/reports/${id}/${action}`);
  },
};
