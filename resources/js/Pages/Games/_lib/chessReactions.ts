import type { ChessGame, ChessReactionId } from '@/Domain/chess/types';

export const REACTIONS = {
  good_luck: ['🍀', 'بالتوفيق'],
  nice: ['👏', 'أحسنت'],
  wow: ['🤩', 'رائع'],
  thinking: ['🤔', 'أفكّر'],
  gg: ['🤝', 'لعبة جميلة'],
  thanks: ['🙏', 'شكراً'],
} satisfies Record<ChessReactionId, [string, string]>;

/** A finished game allows a short exchange of reactions, including on reload.
 * Both timestamps come from the server so a skewed device clock is harmless. */
export function reactionWindow(game: Pick<ChessGame, 'status' | 'updated_at' | 'server_now'>): number {
  if (game.status === 'active') return Infinity;
  if (game.status !== 'finished') return 0;
  const elapsed = Date.parse(game.server_now) - Date.parse(game.updated_at);
  return Math.max(0, 30_000 - Math.max(0, elapsed));
}
