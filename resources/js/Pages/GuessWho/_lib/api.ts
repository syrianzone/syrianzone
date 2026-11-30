import { api as client, API_V1 } from '@/Lib/api';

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
  createRoom(categoryId: number | 'random', playerSession: string | null): Promise<{ room_code: string }> {
    return client.post(`${API_V1}/guesswho/rooms`, { category_id: categoryId, player_session: playerSession });
  },

  join(roomCode: string, playerSession: string): Promise<{ status: string; role: 'player_1' | 'player_2' }> {
    return client.post(`${API_V1}/guesswho/rooms/${roomCode}/join`, { player_session: playerSession });
  },

  sendAction(roomCode: string, senderSession: string, action: string, payload: Record<string, unknown>): Promise<unknown> {
    return client.post(`${API_V1}/guesswho/rooms/${roomCode}/actions`, {
      sender_session: senderSession,
      action,
      payload,
    });
  },

  state(roomCode: string, senderSession: string): Promise<GuessWhoState> {
    return client.get(`${API_V1}/guesswho/rooms/${roomCode}/state`, { params: { sender_session: senderSession } });
  },
};
