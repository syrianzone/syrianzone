import { api as client, API_V1, type ApiEnvelope } from '@/Lib/api';
import type { BoardDoc } from './types';

const base = `${API_V1}/board`;

interface BoardState {
  document: unknown;
  updated_at: string | null;
}

export const api = {
  async getBoard(): Promise<BoardState> {
    return (await client.get<ApiEnvelope<BoardState>>(base)).data;
  },

  async putBoard(document: BoardDoc, options?: { keepalive?: boolean }): Promise<{ updated_at: string }> {
    return (await client.put<ApiEnvelope<{ updated_at: string }>>(base, { document }, options)).data;
  },
};
