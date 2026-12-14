// «لودو» and «برسيس»: words for what happened on the board, shared by the
// offline tables and the online page. No React and no browser.

import type { CardTable } from '@/Domain/cards/types';
import { HOME, type LudoState } from './ludo';
import { KHAL, KITCHEN, THROW_NAMES, THROW_STEPS, hasKhal, type BarsisState } from './barsis';
import { endText, seatName } from './cardOnline';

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

/** The last thing that happened, as a sentence; `names` per seat. */
export function eventText(state: RaceState, names: string[]): string {
  const last = state.last;
  if (!last) return '';
  const who = names[last.seat] ?? '';
  if (isBarsis(state)) {
    const event = state.last;
    if (!event) return '';
    if (event.ups) return `${who} رمى الودع: ${event.ups.map(throwLabel).join('، ')}`;
    const captured = event.captured?.length ? `، وأكل ${event.captured.length === 1 ? 'حجراً' : `${event.captured.length} أحجار`}` : '';
    const where = event.to === KITCHEN ? 'إلى المطبخ' : event.from === -1 ? 'إلى اللوح' : `${event.value === KHAL ? 'خطوة الخال' : `${event.value} خطوات`}`;
    return `${who} حرّك حجراً ${where}${captured}`;
  }
  const event = (state as LudoState).last;
  if (!event) return '';
  if (event.piece === null) return `${who} رمى ${event.roll}${event.roll === 6 ? '' : ' ولا حركة له'}`;
  const captured = event.captured.length ? `، وأعاد ${event.captured.length === 1 ? 'قطعة' : `${event.captured.length} قطع`} إلى البيت` : '';
  const where = event.to === HOME ? 'إلى النهاية' : event.from === -1 ? 'خارج البيت' : `${event.roll} خانات`;
  return `${who} حرّك قطعة ${where}${captured}`;
}

/** How many pieces each seat has brought home. */
export function homeCounts(state: RaceState): number[] {
  const goal = isBarsis(state) ? KITCHEN : HOME;
  return state.pieces.map((row) => row.filter((p) => p === goal).length);
}

/** Names per seat at an online table: the handle, or the computer. */
export function tableNames(table: CardTable): string[] {
  return table.seats.map((s) => seatName(table, s.seat));
}

/**
 * One sentence for the polite live region: what happened since the last
 * version and whose turn it is. The viewer's own actions are not repeated.
 */
export function describeRaceChange(prev: CardTable | null, next: CardTable): string {
  if (!prev || prev.code !== next.code) return '';
  const parts: string[] = [];
  if (prev.status === 'waiting' && next.status === 'active') parts.push('بدأت اللعبة');
  const state = next.state as RaceState | null;
  if (state?.last && next.step !== prev.step && state.last.seat !== next.my_seat) {
    const text = eventText(state, tableNames(next));
    if (text) parts.push(text);
  }
  if (next.status === 'active' && next.turn === next.my_seat && prev.turn !== next.my_seat) parts.push('دورك');
  if (prev.status === 'active' && next.status !== 'active') parts.push(endText(next));
  return parts.join('، ');
}
