// «لودو» and «برسيس»: words for what happened on the board, shared by the
// offline tables and the online page. No React and no browser.

import type { BarsisEvent, CardTable, LudoEvent } from '@/Domain/cards/types';
import { formatArabicCount, type ArabicCountForms } from '@/Lib/arabicCount';
import { HOME, lostToSixes, type LudoState } from './ludo';
import { KHAL, KITCHEN, THROW_NAMES, THROW_STEPS, hasKhal, type BarsisState } from './barsis';
import { awayText, endText, seatName } from './cardOnline';

export type RaceState = LudoState | BarsisState;

export function isBarsis(state: RaceState): state is BarsisState {
  return 'pool' in state;
}

/** One throw of the shells, e.g. «دست: 10 وخال». */
export function throwLabel(up: number): string {
  return `${THROW_NAMES[up]}: ${THROW_STEPS[up]}${hasKhal(up) ? ' وخال' : ''}`;
}

/** A value in the Barsis pool: the خال or a number of steps. */
export function poolLabel(value: number): string {
  return value === KHAL ? 'خال' : String(value);
}

/** What is left of a throw, each value once: throws of one value are the same choice, and the rules offer the first. */
export function poolGroups(pool: number[]): { value: number; index: number; count: number }[] {
  return [...new Set(pool)].map((value) => ({ value, index: pool.indexOf(value), count: pool.filter((other) => other === value).length }));
}

const TIMES: ArabicCountForms = { one: 'مرة', two: 'مرتين', few: 'مرات', many: 'مرة' };

/** How many times a value was thrown, for a screen reader. */
export const timesText = (count: number): string => formatArabicCount(count, TIMES);

const STEPS: ArabicCountForms = { one: 'خطوة', two: 'خطوتين', few: 'خطوات', many: 'خطوة' };
const SQUARES: ArabicCountForms = { one: 'خانة', two: 'خانتين', few: 'خانات', many: 'خانة' };
const STONES: ArabicCountForms = { one: 'حجراً', two: 'حجرين', few: 'أحجار', many: 'حجراً' };
const PIECES: ArabicCountForms = { one: 'قطعة', two: 'قطعتين', few: 'قطع', many: 'قطعة' };

/** Whose throw or piece it is; null for the reader. */
type Who = string | null;

function barsisText(event: BarsisEvent, who: Who): string {
  if (event.ups) return `${who === null ? 'رميتك' : `رمية ${who}`}: ${event.ups.map(throwLabel).join('، ')}`;
  const { from = 0, to = 0, captured = [] } = event;
  const where = to === KITCHEN ? 'دخل المطبخ' : from < 0 ? 'نزل إلى اللوح' : `مشى ${formatArabicCount(to - from, STEPS)}`;
  return `${who === null ? 'حجرك' : `حجر ${who}`} ${where}${captured.length > 0 ? `، وأكل ${formatArabicCount(captured.length, STONES)}` : ''}`;
}

function ludoText({ piece, roll, from, to, captured }: LudoEvent, who: Who, after: string): string {
  if (piece === null) return `${who === null ? 'رميتك' : `رمية ${who}`}: ${roll}${after}`;
  const where = to === HOME ? 'وصلت إلى النهاية' : from === -1 ? 'خرجت من البيت' : `مشت ${formatArabicCount(roll, SQUARES)}`;
  return `${who === null ? 'قطعتك' : `قطعة ${who}`} ${where}${captured.length > 0 ? `، وأعادت ${formatArabicCount(captured.length, PIECES)} إلى البيت` : ''}`;
}

/** The last thing that happened, as a sentence about the pieces, so it reads the same whoever plays; `names` per seat, `me` the reader's. */
export function eventText(state: RaceState, names: string[], me: number | null = null): string {
  const { last } = state;
  if (!last) return '';
  const who = last.seat === me ? null : (names[last.seat] ?? '');
  if (isBarsis(state)) return barsisText(last as BarsisEvent, who);
  const stuck = lostToSixes(state) ? ' للمرة الثالثة على التوالي، فانتقل الدور' : '، ولا حركة';
  return ludoText(last as LudoEvent, who, state.phase === 'move' ? '' : stuck);
}

/** The last action of a state that came after another; the same throw twice is told as such, or a screen reader stays silent. */
function newsText(prev: RaceState | null, next: RaceState, names: string[], me: number | null): string {
  const again = !!prev?.last && JSON.stringify(prev.last) === JSON.stringify(next.last);
  return `${again ? 'مرة أخرى، ' : ''}${eventText(next, names, me)}`;
}

/** How many pieces each seat has brought home. */
export function homeCounts(state: RaceState): number[] {
  const goal = isBarsis(state) ? KITCHEN : HOME;
  return state.pieces.map((row) => row.filter((p) => p === goal).length);
}

/** The same for a table on this device: what happened, and the reader's turn. The board plays an only move by itself, so theirs are told too. */
export function describeRace(prev: RaceState, next: RaceState, names: string[], me = 0): string {
  const mine = next.phase !== 'over' && next.turn === me && (prev.turn !== me || prev.phase === 'over' || prev.phase !== next.phase);
  return [newsText(prev, next, names, me), mine && 'دورك'].filter(Boolean).join('، ');
}

/** Names per seat at an online table: the handle, or the computer. */
export function tableNames(table: CardTable): string[] {
  return table.seats.map((s) => seatName(table, s.seat));
}

/**
 * One sentence for the polite live region: what happened since the last
 * version and whose turn it is.
 */
export function describeRaceChange(prev: CardTable | null, next: CardTable): string {
  if (!prev || prev.code !== next.code) return '';
  const parts: string[] = [];
  if (prev.status === 'waiting' && next.status === 'active') parts.push('بدأت اللعبة');
  const state = next.state as RaceState | null;
  if (state?.last && next.step !== prev.step) {
    parts.push(newsText(prev.state as RaceState | null, state, tableNames(next), next.my_seat));
  }
  if (next.status === 'active' && next.turn === next.my_seat && prev.turn !== next.my_seat) parts.push('دورك');
  parts.push(awayText(prev, next));
  if (prev.status === 'active' && next.status !== 'active') parts.push(endText(next));
  return parts.filter(Boolean).join('، ');
}
