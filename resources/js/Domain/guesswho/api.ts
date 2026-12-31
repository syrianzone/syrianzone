import { api as client, API_V1, type ApiEnvelope } from '@/Lib/api';
import { adminWrite, type SubmitOptions } from '@/Lib/useJsonForm';
import type { paths } from '@/types/api.generated';

/**
 * Guess Who's room endpoints (`/api/v1/guesswho/rooms`) and admin CRUD endpoints:
 * the lobby creates a room, the room page joins, sends actions and reads the
 * authoritative state; the admin console manages categories and characters.
 */

const ROOMS = `${API_V1}/guesswho/rooms`;
const ADMIN = `${API_V1}/admin/guesswho`;

/** The authoritative snapshot the server returns when a player rejoins. */
export type GuessWhoState = NonNullable<
  paths['/v1/guesswho/rooms/{roomCode}/state']['get']['responses'][200]['content']['application/json']['data']
>;

export type GuessWhoCreateRoomResponse = NonNullable<
  paths['/v1/guesswho/rooms']['post']['responses'][201]['content']['application/json']['data']
>;

export type GuessWhoJoinRoomResponse = NonNullable<
  paths['/v1/guesswho/rooms/{roomCode}/join']['post']['responses'][200]['content']['application/json']['data']
>;

export interface GuessWhoCategoryPayload {
  name_ar: string;
  name_en: string;
  slug: string;
  is_active: boolean;
}

export const guessWhoApi = {
  async createRoom(categoryId: number | 'random', playerSession: string | null): Promise<GuessWhoCreateRoomResponse> {
    return (
      await client.post<ApiEnvelope<GuessWhoCreateRoomResponse>>(ROOMS, {
        category_id: categoryId,
        player_session: playerSession,
      })
    ).data;
  },

  async join(roomCode: string, playerSession: string): Promise<GuessWhoJoinRoomResponse> {
    return (
      await client.post<ApiEnvelope<GuessWhoJoinRoomResponse>>(`${ROOMS}/${roomCode}/join`, {
        player_session: playerSession,
      })
    ).data;
  },

  sendAction(roomCode: string, senderSession: string, action: string, payload: Record<string, unknown>): Promise<unknown> {
    return client.post(`${ROOMS}/${roomCode}/actions`, {
      sender_session: senderSession,
      action,
      payload,
    });
  },

  async state(roomCode: string, senderSession: string): Promise<GuessWhoState> {
    const res = await client.get<ApiEnvelope<GuessWhoState>>(`${ROOMS}/${roomCode}/state`, {
      params: { sender_session: senderSession },
    });
    return res.data;
  },
};

export const guessWhoAdminApi = {
  createCategory(payload: GuessWhoCategoryPayload, options?: SubmitOptions<unknown>): Promise<boolean> {
    return adminWrite('post', `${ADMIN}/categories`, payload, options);
  },

  updateCategory(id: number, payload: GuessWhoCategoryPayload, options?: SubmitOptions<unknown>): Promise<boolean> {
    return adminWrite('put', `${ADMIN}/categories/${id}`, payload, options);
  },

  deleteCategory(id: number, options?: SubmitOptions<unknown>): Promise<boolean> {
    return adminWrite('delete', `${ADMIN}/categories/${id}`, undefined, options);
  },

  createCharacter(formData: FormData, options?: SubmitOptions<unknown>): Promise<boolean> {
    return adminWrite('post', `${ADMIN}/characters`, formData, options);
  },

  updateCharacter(id: number, formData: FormData, options?: SubmitOptions<unknown>): Promise<boolean> {
    return adminWrite('post', `${ADMIN}/characters/${id}`, formData, options);
  },

  deleteCharacter(id: number, options?: SubmitOptions<unknown>): Promise<boolean> {
    return adminWrite('delete', `${ADMIN}/characters/${id}`, undefined, options);
  },
};
