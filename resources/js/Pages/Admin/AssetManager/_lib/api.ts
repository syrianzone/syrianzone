import { api as client, API_V1, dataOf, type ApiEnvelope } from '@/Lib/api';

/**
 * The hosted-file endpoints the asset manager calls: one page listing (paged by
 * cursor), an upload and a delete. The paths and the wire shapes live here so
 * the page never spells an API URL (`routes/web.php` owns the group).
 */

export interface R2File {
  path: string;
  filename: string;
  folder: string;
  size: number;
  last_modified: number | null;
  url: string;
}

/** One cursor page of files, with this page's byte total. */
export interface AssetPage {
  files: R2File[];
  total_size: number;
  next_cursor: string | null;
  has_more: boolean;
}

/**
 * The list answer on the wire: the files as `data` with the cursor in `meta`,
 * or the flat keys the previous release sends during a deploy (ADR-0003).
 */
type AssetListWire = Partial<ApiEnvelope<R2File[], Record<string, never>, Partial<Omit<AssetPage, 'files'>>>> & Partial<AssetPage>;

export interface UploadResult {
  url: string;
  filename: string;
  size: number;
}

const base = `${API_V1}/admin/assets`;

export const assetsApi = {
  async list(params: { refresh?: 0 | 1; cursor?: string }): Promise<AssetPage> {
    const res = await client.get<AssetListWire>(`${base}/list`, { params });
    return {
      files: res.data ?? res.files ?? [],
      total_size: res.meta?.total_size ?? res.total_size ?? 0,
      next_cursor: res.meta?.next_cursor ?? res.next_cursor ?? null,
      has_more: res.meta?.has_more ?? res.has_more ?? false,
    };
  },

  async upload(file: File, folder: string): Promise<UploadResult> {
    const form = new FormData();
    form.append('file', file);
    form.append('folder', folder);
    // dataOf: the previous release answers the bare result during a deploy.
    return dataOf(await client.post<ApiEnvelope<UploadResult> | UploadResult>(`${base}/upload`, form));
  },

  /** Answers 204 with no body. */
  remove(path: string): Promise<unknown> {
    return client.delete(`${base}/delete`, { path });
  },
};
