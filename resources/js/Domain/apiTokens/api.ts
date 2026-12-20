import { api as client, API_V1, type ApiEnvelope } from '@/Lib/api';
import type { paths } from '@/types/api.generated';

/**
 * The agent-token endpoints the admin page calls: mint, single revoke, and the
 * superadmin's "revoke every token of this account". The page owns the row and
 * page-prop shapes; this module owns the paths and the answers.
 */

const base = `${API_V1}/admin/api-tokens`;

export type IssuedApiToken = NonNullable<
  paths['/v1/admin/api-tokens']['post']['responses'][201]['content']['application/json']['data']
>;

/** An answer on the wire: the result as `data`, the confirmation as `meta.message`. */
type Confirmed<T> = ApiEnvelope<T, Record<string, never>, { message: string }>;

const messageOf = (res: Confirmed<unknown>): string => res.meta?.message ?? '';

export const apiTokensApi = {
  /** Mints a token; `plain_text_token` is shown once and cannot be read again. */
  async issue(input: { user_id: number; name: string; ttl: string; permissions: string[] }): Promise<{ plain_text_token: string; message: string }> {
    const res = await client.post<Confirmed<IssuedApiToken>>(base, input);
    return { plain_text_token: res.data.plain_text_token, message: messageOf(res) };
  },

  async revoke(id: number): Promise<{ message: string }> {
    return { message: messageOf(await client.delete<Confirmed<null>>(`${base}/${id}`)) };
  },

  async revokeAllForUser(userId: number): Promise<{ message: string }> {
    return { message: messageOf(await client.delete<Confirmed<null>>(`${API_V1}/admin/users/${userId}/api-tokens`)) };
  },
};
