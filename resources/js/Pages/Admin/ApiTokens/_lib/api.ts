import { api as client, API_V1, type ApiEnvelope } from '@/Lib/api';

/**
 * The agent-token endpoints the admin page calls: mint, single revoke, and the
 * superadmin's "revoke every token of this account". The page owns the row and
 * page-prop shapes; this module owns the paths and the answers.
 */

const base = `${API_V1}/admin/api-tokens`;

type Confirmed = { message: string };

/**
 * An answer on the wire: the envelope (`data`, `meta.message`), or the flat
 * keys the previous release sends during a deploy (ADR-0003).
 */
type Wire<T, Flat = object> = Partial<ApiEnvelope<T, Record<string, never>, Confirmed>> & Partial<Flat & Confirmed>;

const messageOf = (res: Wire<unknown>): string => res.meta?.message ?? res.message ?? '';

export const apiTokensApi = {
  /** Mints a token; `plain_text_token` is shown once and cannot be read again. */
  async issue(input: { user_id: number; name: string; ttl: string; permissions: string[] }): Promise<{ plain_text_token: string; message: string }> {
    const res = await client.post<Wire<{ plain_text_token: string }, { plain_text_token: string }>>(base, input);
    return { plain_text_token: res.data?.plain_text_token ?? res.plain_text_token ?? '', message: messageOf(res) };
  },

  async revoke(id: number): Promise<{ message: string }> {
    return { message: messageOf(await client.delete<Wire<null>>(`${base}/${id}`)) };
  },

  async revokeAllForUser(userId: number): Promise<{ message: string }> {
    return { message: messageOf(await client.delete<Wire<null>>(`${API_V1}/admin/users/${userId}/api-tokens`)) };
  },
};
