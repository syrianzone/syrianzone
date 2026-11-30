import { api as client, API_V1, dataOf, type ApiEnvelope } from '@/Lib/api';
import type { BoardDoc } from './types';

const base = `${API_V1}/board`;

interface BoardState {
  document: unknown;
  updated_at: string | null;
}

// dataOf also reads the bare body the previous release's container answers
// during a deploy (ADR-0003).
export const api = {
  async getBoard(): Promise<BoardState> {
    return dataOf(await client.get<ApiEnvelope<BoardState> | BoardState>(base));
  },

  async putBoard(document: BoardDoc, options?: { keepalive?: boolean }): Promise<{ updated_at: string }> {
    type Saved = { updated_at: string };
    return dataOf(await client.put<ApiEnvelope<Saved> | Saved>(base, { document }, options));
  },
};
