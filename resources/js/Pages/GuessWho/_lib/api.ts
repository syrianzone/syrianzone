import { api as client, API_V1, type ApiEnvelope } from '@/Lib/api';

/**
 * Guess Who's room endpoints (`/api/v1/guesswho/rooms`): the lobby creates a
 * room, the room page joins, sends actions and reads the authoritative state.
 */

/** The authoritative snapshot the server returns when a player rejoins. */
interface GuessWhoState {
  /** This player's slot. Turn and winner are slots too, never session ids. */
  self?: 'player_1' | 'player_2';
  myCharacterId?: number | null;
  myEliminated?: number[];
  opponentRemaining?: number;
  status?: string;
  turn?: string;
  winner?: string;
}

export const guessWhoApi = {
  async createRoom(categoryId: number | 'random', playerSession: string | null): Promise<{ room_code: string }> {
    return (await client.post<ApiEnvelope<{ room_code: string }>>(`${API_V1}/guesswho/rooms`, { category_id: categoryId, player_session: playerSession })).data;
  },

  async join(roomCode: string, playerSession: string): Promise<{ role: 'player_1' | 'player_2' }> {
    return (await client.post<ApiEnvelope<{ role: 'player_1' | 'player_2' }>>(`${API_V1}/guesswho/rooms/${roomCode}/join`, { player_session: playerSession })).data;
  },

  sendAction(roomCode: string, senderSession: string, action: string, payload: Record<string, unknown>): Promise<unknown> {
    return client.post(`${API_V1}/guesswho/rooms/${roomCode}/actions`, {
      sender_session: senderSession,
      action,
      payload,
    });
  },

  async state(roomCode: string, senderSession: string): Promise<GuessWhoState> {
    const res = await client.get<ApiEnvelope<GuessWhoState>>(`${API_V1}/guesswho/rooms/${roomCode}/state`, {
      params: { sender_session: senderSession },
    });
    return res.data;
  },
};
