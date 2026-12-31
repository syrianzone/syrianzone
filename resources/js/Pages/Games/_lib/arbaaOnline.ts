// «الأربعة تربح» online: pure helpers between the server's `ArbaaGame` and the
// board. No React and no browser. The server is the referee; the client only
// replays the move string to draw the position and words the outcome.

import type { ArbaaGame, ArbaaPace, ArbaaPlayerRef } from '@/Domain/arbaa/types';
import { decodeMoves, newGame, other, type ArbaaState, type Player } from './arbaa';

export const HANDLE_MIN = 3;
export const HANDLE_MAX = 20;
/** The server's rule (`^[\p{Arabic}A-Za-z0-9_]+$`), in JavaScript's spelling. */
export const HANDLE_PATTERN = /^[\p{Script=Arabic}A-Za-z0-9_]+$/u;
export const HANDLE_HINT = 'من 3 إلى 20 حرفاً: حروف عربية أو لاتينية وأرقام و_ فقط، دون مسافات.';

/** The Arabic reason a handle is refused, or null when it looks valid. */
export function handleError(raw: string): string | null {
  const handle = raw.trim();
  if (!handle) return 'اكتب اسماً مستعاراً.';
  const length = [...handle].length;
  if (length < HANDLE_MIN) return `الاسم قصير: ${HANDLE_MIN} أحرف على الأقل.`;
  if (length > HANDLE_MAX) return `الاسم طويل: ${HANDLE_MAX} حرفاً على الأكثر.`;
  if (!HANDLE_PATTERN.test(handle)) return 'استعمل الحروف والأرقام و_ فقط، دون مسافات أو رموز.';
  return null;
}

export const PACE_LABEL: Record<ArbaaPace, string> = {
  live: 'سريعة: دقيقتان للحركة',
  daily: 'يومية: يوم للحركة',
};

export const PACE_SHORT: Record<ArbaaPace, string> = {
  live: 'سريعة',
  daily: 'يومية',
};

/** The board the move string draws. An unreadable string draws an empty board. */
export function gameToState(game: Pick<ArbaaGame, 'moves'>): ArbaaState {
  return decodeMoves(game.moves) ?? newGame();
}

/** The cells to ring: the server's line, else the line the replay found. */
export function winningCells(game: Pick<ArbaaGame, 'winning_line'>, state: ArbaaState): readonly number[] {
  return game.winning_line.length ? game.winning_line : state.line;
}

export function playerRef(game: Pick<ArbaaGame, 'players'>, side: Player): ArbaaPlayerRef | null {
  return side === 1 ? game.players.one : game.players.two;
}

/** Which side `handle` plays, or null for a spectator (or an unknown handle). */
export function sideOf(game: Pick<ArbaaGame, 'players'>, handle: string | null | undefined): Player | null {
  if (!handle) return null;
  const key = handle.toLocaleLowerCase();
  if (game.players.one?.handle.toLocaleLowerCase() === key) return 1;
  if (game.players.two?.handle.toLocaleLowerCase() === key) return 2;
  return null;
}

/** A player's name for copy: the handle, or a neutral word for an empty seat. */
export function nameOf(game: Pick<ArbaaGame, 'players'>, side: Player): string {
  return playerRef(game, side)?.handle ?? (side === 1 ? 'اللاعب الأول' : 'اللاعب الثاني');
}

/**
 * True when `incoming` should replace `current`: another game, or a newer
 * version of the same one. Broadcasts and polls can arrive out of order.
 */
export function isNewer(current: Pick<ArbaaGame, 'code' | 'version'> | null, incoming: Pick<ArbaaGame, 'code' | 'version'>): boolean {
  if (!current || current.code !== incoming.code) return true;
  return incoming.version > current.version;
}

export function isLive(game: Pick<ArbaaGame, 'status'>): boolean {
  return game.status === 'waiting' || game.status === 'active';
}

/** Milliseconds left until `deadline` (ISO), clamped at zero; null with no deadline. */
export function msLeft(deadline: string | null, now: number): number | null {
  if (!deadline) return null;
  const at = Date.parse(deadline);
  if (Number.isNaN(at)) return null;
  return Math.max(0, at - now);
}

/** `m:ss` under an hour, `h:mm:ss` from an hour up; Western digits. */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

/** A rating change as a signed number: `+16`, `-16`, `0`. */
export function formatDelta(delta: number): string {
  return delta > 0 ? `+${delta}` : String(delta);
}

export function ratingChangeFor(game: Pick<ArbaaGame, 'rating_change'>, side: Player): number | null {
  if (!game.rating_change) return null;
  return side === 1 ? game.rating_change.one : game.rating_change.two;
}

/** The status line for a game, worded for `me` (null for a spectator). */
export function statusText(game: ArbaaGame, me: Player | null): string {
  if (game.status === 'waiting') {
    return me === 1 ? 'بانتظار خصم ينضم إلى المباراة…' : `${nameOf(game, 1)} ينتظر خصماً.`;
  }
  if (game.status === 'active') {
    if (me === game.turn) return 'دورك';
    if (me) return `دور ${nameOf(game, game.turn)}، بانتظار حركته…`;
    return `دور ${nameOf(game, game.turn)}`;
  }
  return endText(game, me);
}

/** How a finished or cancelled game ended, worded for `me` (null for a spectator). */
export function endText(game: ArbaaGame, me: Player | null): string {
  const winner = game.winner;
  const loser = winner ? other(winner) : null;
  switch (game.end_reason) {
    case 'line':
      if (!winner) break;
      if (me) return me === winner ? 'فزت! أربعة متتالية.' : `خسرت: صفّ ${nameOf(game, winner)} أربعة متتالية.`;
      return `فاز ${nameOf(game, winner)} بأربعة متتالية.`;
    case 'draw':
      return 'تعادل: امتلأت اللوحة.';
    case 'resign':
      if (!winner || !loser) break;
      if (me) return me === winner ? `استسلم ${nameOf(game, loser)}، ففزت.` : 'استسلمتَ، فخسرت المباراة.';
      return `استسلم ${nameOf(game, loser)}، ففاز ${nameOf(game, winner)}.`;
    case 'timeout':
      if (!winner || !loser) break;
      if (me) return me === winner ? `انتهى وقت ${nameOf(game, loser)}، ففزت.` : 'انتهى وقتك، فخسرت المباراة.';
      return `انتهى وقت ${nameOf(game, loser)}، ففاز ${nameOf(game, winner)}.`;
    case 'aborted':
      return 'انتهت المباراة قبل أن يلعب الطرفان، فلا تُحتسب في التصنيف.';
    case 'expired':
      return 'انقضى يوم دون أن ينضم أحد، فأُلغيت الدعوة.';
    case 'cancelled':
      return 'ألغى صاحب المباراة الدعوة.';
  }
  if (game.status === 'cancelled') return 'أُلغيت المباراة.';
  if (winner) return me ? (me === winner ? 'فزت!' : 'خسرت.') : `فاز ${nameOf(game, winner)}.`;
  return 'انتهت المباراة.';
}

/** The outcome of a finished game for one side, for record lists. */
export type SideResult = 'win' | 'loss' | 'draw' | 'void';

export function resultFor(game: ArbaaGame, side: Player): SideResult {
  if (game.status !== 'finished' || game.end_reason === 'aborted') return 'void';
  if (game.winner === null) return 'draw';
  return game.winner === side ? 'win' : 'loss';
}

export const RESULT_LABEL: Record<SideResult, string> = {
  win: 'فوز',
  loss: 'خسارة',
  draw: 'تعادل',
  void: 'دون نتيجة',
};

/**
 * The sentences for the moves `next` adds to `prev`, for the live region:
 * "أسقط sami قرصاً في العمود 4." Empty when nothing was added (or the move
 * string was rewritten, which the server never does).
 */
export function describeNewMoves(prev: Pick<ArbaaGame, 'moves'> | null, next: ArbaaGame, me: Player | null): string[] {
  const before = prev?.moves ?? '';
  if (!next.moves.startsWith(before) || next.moves.length === before.length) return [];
  const lines: string[] = [];
  for (let ply = before.length; ply < next.moves.length; ply++) {
    const side: Player = ply % 2 === 0 ? 1 : 2;
    const column = next.moves[ply];
    lines.push(side === me ? `أسقطتَ قرصاً في العمود ${column}.` : `أسقط ${nameOf(next, side)} قرصاً في العمود ${column}.`);
  }
  return lines;
}
