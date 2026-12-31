// «شطرنج» online: pure helpers between the server's `ChessGame` and the page.
// No React and no browser. The server is the referee; the client replays the
// moves to draw the position, runs the clocks between updates and words the
// outcome.

import type { ChessGame, ChessPace, ChessPlayerRef, ChessSide } from '@/Domain/chess/types';
import { COLOUR_NAME, other, type Colour } from './chess';

export { formatCountdown, formatDelta, handleError, HANDLE_HINT, HANDLE_MAX, isLive, isNewer } from './arbaaOnline';

export const PACE_LABEL: Record<ChessPace, string> = {
  blitz: 'خاطفة: 5 دقائق + 3 ثوانٍ',
  rapid: 'سريعة: 10 دقائق + 5 ثوانٍ',
  daily: 'يومية: يوم لكل نقلة',
};

export const PACE_SHORT: Record<ChessPace, string> = {
  blitz: '5+3',
  rapid: '10+5',
  daily: 'يومية',
};

export function playerRef(game: Pick<ChessGame, 'players'>, side: ChessSide): ChessPlayerRef | null {
  return side === 'w' ? game.players.white : game.players.black;
}

/** Which side `handle` plays, or null for a spectator (or an unknown handle). */
export function sideOf(game: Pick<ChessGame, 'players'>, handle: string | null | undefined): ChessSide | null {
  if (!handle) return null;
  const key = handle.toLocaleLowerCase();
  if (game.players.white?.handle.toLocaleLowerCase() === key) return 'w';
  if (game.players.black?.handle.toLocaleLowerCase() === key) return 'b';
  return null;
}

/** A player's name for copy: the handle, or the colour for an empty seat. */
export function nameOf(game: Pick<ChessGame, 'players'>, side: ChessSide): string {
  return playerRef(game, side)?.handle ?? COLOUR_NAME[side];
}

export function ratingChangeFor(game: Pick<ChessGame, 'rating_change'>, side: ChessSide): number | null {
  if (!game.rating_change) return null;
  return side === 'w' ? game.rating_change.white : game.rating_change.black;
}

/** How far the server's clock is ahead of this one (ms), measured when a game arrived. */
export function clockSkew(game: Pick<ChessGame, 'server_now'>, receivedAt: number): number {
  const server = Date.parse(game.server_now);
  return Number.isNaN(server) ? 0 : server - receivedAt;
}

/**
 * Each side's time left (ms) at `now` (this device's clock), given the skew
 * measured when the game arrived. Only the running side counts down.
 */
export function clockAt(
  game: Pick<ChessGame, 'clock' | 'turn_deadline_at' | 'status'>,
  now: number,
  skew: number,
): Record<ChessSide, number> {
  const left = { w: game.clock.white_ms, b: game.clock.black_ms };
  const running = game.status === 'active' ? game.clock.running : null;
  if (running && game.turn_deadline_at) {
    const deadline = Date.parse(game.turn_deadline_at);
    if (!Number.isNaN(deadline)) left[running] = Math.max(0, deadline - (now + skew));
  }
  return left;
}

/** Time left (ms) for a live game's first move, which is not on the banks; null otherwise. */
export function firstMoveLeft(game: Pick<ChessGame, 'clock' | 'turn_deadline_at' | 'status'>, now: number, skew: number): number | null {
  if (game.status !== 'active' || game.clock.running || !game.turn_deadline_at) return null;
  const deadline = Date.parse(game.turn_deadline_at);
  return Number.isNaN(deadline) ? null : Math.max(0, deadline - (now + skew));
}

/** `m:ss` under ten minutes with tenths under twenty seconds, `h:mm:ss` from an hour. */
export function formatClock(ms: number): string {
  const total = Math.max(0, ms);
  if (total < 20_000) {
    const tenths = Math.floor(total / 100);
    return `0:${String(Math.floor(tenths / 10)).padStart(2, '0')}.${tenths % 10}`;
  }
  const seconds = Math.ceil(total / 1000);
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

/** The status line for a game, worded for `me` (null for a spectator). */
export function statusText(game: ChessGame, me: ChessSide | null): string {
  if (game.status === 'waiting') {
    const creator = game.creator;
    return me === creator ? 'بانتظار خصم ينضم إلى المباراة…' : `${nameOf(game, creator)} ينتظر خصماً.`;
  }
  if (game.status === 'active') {
    if (me === game.turn) return 'دورك';
    if (me) return `دور ${nameOf(game, game.turn)}، بانتظار نقلته…`;
    return `دور ${nameOf(game, game.turn)} (${COLOUR_NAME[game.turn]})`;
  }
  return endText(game, me);
}

/** How a finished or cancelled game ended, worded for `me` (null for a spectator). */
export function endText(game: ChessGame, me: ChessSide | null): string {
  const winner = game.winner;
  const loser: Colour | null = winner ? other(winner) : null;
  const won = (text: string) => (me ? (me === winner ? 'فزت! ' : 'خسرت. ') : '') + text;
  switch (game.end_reason) {
    case 'checkmate':
      if (!winner) break;
      return won(`كش مات: فاز ${nameOf(game, winner)} (${COLOUR_NAME[winner]}).`);
    case 'resign':
      if (!winner || !loser) break;
      if (me === loser) return 'استسلمتَ، فخسرت المباراة.';
      return won(`استسلم ${nameOf(game, loser)}، ففاز ${nameOf(game, winner)}.`);
    case 'timeout':
      if (!winner || !loser) break;
      if (me === loser) return 'انتهى وقتك، فخسرت المباراة.';
      return won(`انتهى وقت ${nameOf(game, loser)}، ففاز ${nameOf(game, winner)}.`);
    case 'timeout_insufficient':
      return `تعادل: انتهى وقت ${nameOf(game, game.turn)}، لكن خصمه لا يملك ما يكفي لكش مات.`;
    case 'stalemate':
      return 'تعادل: لا نقلة قانونية والملك غير مهدَّد (جمود).';
    case 'insufficient':
      return 'تعادل: لم يبقَ ما يكفي من القطع لكش مات.';
    case 'threefold':
      return 'تعادل: تكرّر الوضع نفسه ثلاث مرات.';
    case 'fifty':
      return 'تعادل: خمسون نقلة لكل طرف دون أكل أو تحريك بيدق.';
    case 'move_limit':
      return 'تعادل: بلغت المباراة الحد الأقصى لعدد النقلات.';
    case 'agreement':
      return 'تعادل بالاتفاق.';
    case 'aborted':
      return 'أُلغيت المباراة قبل أن يلعب الطرفان، فلا تُحتسب في التصنيف.';
    case 'expired':
      return 'انتهت مهلة البحث دون العثور على خصم. لم يتغيّر تصنيفك.';
    case 'cancelled':
      return 'أُلغي البحث عن خصم.';
  }
  if (game.status === 'cancelled') return 'أُلغيت المباراة.';
  if (winner) return won(`فاز ${nameOf(game, winner)}.`);
  return 'انتهت المباراة.';
}

/** The outcome of a finished game for one side, for record lists. */
export type SideResult = 'win' | 'loss' | 'draw' | 'void';

export function resultFor(game: ChessGame, side: ChessSide): SideResult {
  if (game.status !== 'finished' || game.end_reason === 'aborted') return 'void';
  if (game.winner === null) return 'draw';
  return game.winner === side ? 'win' : 'loss';
}

export { RESULT_LABEL } from './arbaaOnline';
