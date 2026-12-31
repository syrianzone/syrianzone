import { api as client, API_V1, type ApiEnvelope } from '@/Lib/api';
import type { paths } from '@/types/api.generated';

/**
 * The hosted-file endpoints the asset manager calls: one page listing (paged by
 * cursor), an upload and a delete. The paths and the wire shapes live here so
 * the page never spells an API URL.
 */

export type R2File = NonNullable<
  paths['/v1/admin/assets/list']['get']['responses'][200]['content']['application/json']['data']
>[number];

/** One cursor page of files, with this page's byte total. */
export interface AssetPage {
  files: R2File[];
  total_size: number;
  next_cursor: string | null;
  has_more: boolean;
}

/** The list answer on the wire: the files as `data`, the cursor and byte total in `meta`. */
type AssetListWire = ApiEnvelope<R2File[], Record<string, never>, Omit<AssetPage, 'files'>>;

export type UploadResult = NonNullable<
  paths['/v1/admin/assets/upload']['post']['responses'][201]['content']['application/json']['data']
>;

const base = `${API_V1}/admin/assets`;

export const assetsApi = {
  async list(params: { refresh?: 0 | 1; cursor?: string }): Promise<AssetPage> {
    const res = await client.get<AssetListWire>(`${base}/list`, { params });
    return {
      files: res.data,
      total_size: res.meta?.total_size ?? 0,
      next_cursor: res.meta?.next_cursor ?? null,
      has_more: res.meta?.has_more ?? false,
    };
  },

  async upload(file: File, folder: string): Promise<UploadResult> {
    const form = new FormData();
    form.append('file', file);
    form.append('folder', folder);
    return (await client.post<ApiEnvelope<UploadResult>>(`${base}/upload`, form)).data;
  },

  /** Answers 204 with no body. */
  remove(path: string): Promise<unknown> {
    return client.delete(`${base}/delete`, { path });
  },
};
