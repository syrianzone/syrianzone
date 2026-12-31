// Online «طرنيب» and «تركس»: pure helpers between the server's `CardTable` and
// the page. No React and no browser. The server is the referee and sends the
// legal actions; the client only places seats around the viewer, names
// players, sorts the hand and words what happened.

import { SUIT_NAME_AR, cardName, type Card, type Suit } from '@/Domain/games/cards';
import type { CardGameSlug, CardTable, CardTableSummary, TarneebView, TrixContractId, TrixView } from '@/Domain/cards/types';
import { power } from './cardGames/hand';
import { bothNames, castName, toName } from './cast';
import { tarneebScore, teamOf } from './tarneeb';
import { CONTRACT_INFO } from './trix';

export { formatCountdown, isLive, isNewer, RESULT_LABEL } from './arbaaOnline';

export const GAME_TITLE: Record<CardGameSlug, string> = { tarneeb: 'طرنيب', trix: 'تركس', ludo: 'لودو', barsis: 'برسيس' };

export const CONTRACT_NAME: Record<TrixContractId, string> = Object.fromEntries(
  Object.entries(CONTRACT_INFO).map(([id, info]) => [id, info.name]),
) as Record<TrixContractId, string>;

/** A card id (`H13`) as the shared card value, face up. */
export function cardOf(id: string): Card {
  return { id, suit: id[0] as Suit, rank: Number(id.slice(1)), faceUp: true };
}

/** Black and red take turns, so two suits never run into each other in the hand. */
const SUIT_ORDER: Record<Suit, number> = { S: 0, H: 1, C: 2, D: 3 };

/** The hand as the offline tables sort it: by suit, high first in tarneeb and low first in trix. */
export function sortHand(game: CardGameSlug, ids: string[]): Card[] {
  const dir = game === 'tarneeb' ? -1 : 1;
  return ids.map(cardOf).sort((a, b) => SUIT_ORDER[a.suit] - SUIT_ORDER[b.suit] || dir * (power(a) - power(b)));
}

/** A turn's length on the server (`CardTables::TURN_MS`), for the line that runs out by a player's name. */
export const TURN_MS = 30_000;

/** Where a seat sits on screen around the viewer: 0 bottom (the viewer), 1 right, 2 top, 3 left. */
export function screenPosition(seat: number, mySeat: number | null): number {
  return (seat - (mySeat ?? 0) + 4) % 4;
}

/** The seat drawn at a screen position: the inverse of screenPosition(). */
export function seatAt(position: number, mySeat: number | null): number {
  return (position + (mySeat ?? 0)) % 4;
}

/** The scoring units as seat groups: teams, or every seat alone. */
export function unitsOf(table: Pick<CardTableSummary, 'teams' | 'seats'>): number[][] {
  return table.teams ? [[0, 2], [1, 3]] : table.seats.map((s) => [s.seat]);
}

export function unitOf(table: Pick<CardTableSummary, 'teams'>, seat: number): number {
  return table.teams ? seat % 2 : seat;
}

/** A seat's name for copy: the handle, the computer player who has it, or an empty seat. */
export function seatName(table: Pick<CardTableSummary, 'seats' | 'status'>, seat: number): string {
  const entry = table.seats[seat];
  if (entry?.player) return entry.player.handle;
  return table.status === 'waiting' ? 'مقعد فارغ' : castName(seat);
}

/** A unit's name: the two partners' names, or the one player's. */
export function unitName(table: Pick<CardTableSummary, 'seats' | 'status' | 'teams'>, unit: number): string {
  return unitsOf(table)[unit].map((seat) => seatName(table, seat)).reduce(bothNames);
}

/** What a holder hears when they are asked. */
export const doubleQuestion = (cards: readonly Card[]): string => `دبل؟ ${cards.map(cardName).join('، ')}`;

/** What everyone hears once the doubled cards are shown. The viewer's own come without a name. */
export function doublesText(doubles: readonly { card: Card; name: string | null }[]): string {
  if (doubles.length === 0) return 'بلا دبل';
  return doubles.map(({ card, name }) => `${name === null ? 'دبلك' : `دبل ${name}`}: ${cardName(card)}`).join('، ');
}

/** What the table shows to everyone who is not asked, while the holders say in secret. */
export const DOUBLING_TEXT = 'التدبيل…';

const isDoubling = (table: CardTable): boolean => isTrix(table) && table.state?.deal?.phase === 'doubling';

/** The status line, worded for the viewer. */
export function statusText(table: CardTable): string {
  if (table.status === 'waiting') {
    return table.my_seat === null ? 'الطاولة تنتظر لاعبين.' : 'بانتظار اللاعبين. يبدأ صاحب الطاولة اللعب متى شاء.';
  }
  if (table.status !== 'active') return endText(table);
  const turn = table.turn;
  if (turn === null) return isDoubling(table) ? DOUBLING_TEXT : 'انتهى الدست، يُوزَّع الورق بعد لحظات…';
  if (turn === table.my_seat) {
    if (table.seats[turn].away) return 'دورك، والحاسوب يلعب عنك حتى تعود.';
    return 'دورك';
  }
  return `دور ${seatName(table, turn)}${table.seats[turn].away ? '، والحاسوب يلعب' : ''}…`;
}

/** How a finished or cancelled table ended, worded for the viewer. */
export function endText(table: CardTableSummary & { my_seat?: number | null }): string {
  switch (table.end_reason) {
    case 'expired':
      return 'انقضى الوقت دون أن تبدأ اللعبة، فأُغلقت الطاولة.';
    case 'cancelled':
      return 'ألغى صاحب الطاولة اللعبة.';
    case 'abandoned':
      return 'غاب كل اللاعبين عن الطاولة، فانتهت اللعبة دون نتيجة.';
  }
  const result = table.result;
  if (!result) return 'انتهت اللعبة.';
  const mine = table.my_seat === null || table.my_seat === undefined ? null : unitOf(table, table.my_seat);
  if (result.winner === null) return 'انتهت اللعبة بالتعادل على المركز الأول.';
  if (mine !== null) {
    if (mine === result.winner) return table.teams ? 'فزتم!' : 'فزت!';
    if (table.teams) return 'خسرتم هذه المرة.';
  }
  return `الفوز ${toName(unitName(table, result.winner))}.`;
}

/** The points line of a finished table: each unit and its total. */
export function totalsText(table: CardTableSummary): string {
  if (!table.result) return '';
  return table.result.totals.map((total, unit) => `${unitName(table, unit)} ${total}`).join(' · ');
}

/** Seconds left until an ISO time, given the server-minus-device skew; null with no time. */
export function msUntil(iso: string | null, now: number, skew: number): number | null {
  if (!iso) return null;
  const at = Date.parse(iso);
  return Number.isNaN(at) ? null : Math.max(0, at - (now + skew));
}

export function isTarneeb(table: CardTable): table is CardTable & { game: 'tarneeb'; state: TarneebView | null } {
  return table.game === 'tarneeb';
}

/** The two totals as the table shows them: the server adds a finished round only when it deals the next. */
export function tarneebTotals({ match, round }: TarneebView, over: boolean): number[] {
  if (!over || round.declarer === null || round.high_bid === null) return match.scores;
  const brought = tarneebScore(round.high_bid, teamOf(round.declarer), round.tricks);
  return match.scores.map((score, team) => score + brought[team]);
}

export function isTrix(table: CardTable): table is CardTable & { game: 'trix'; state: TrixView | null } {
  return table.game === 'trix';
}

/** Every card played to the current deal, in order, from a view. */
function trickPlays(table: CardTable): { seat: number; card: string }[] {
  if (!table.state) return [];
  if (isTarneeb(table)) return (table.state as TarneebView).round.trick;
  return (table.state as TrixView).deal?.trick ?? [];
}

/** What the table shows while the computer plays the reader's seat, and tells once when it takes it. */
export const AWAY_TEXT = 'الحاسوب يلعب عنك';

export function awayText(prev: CardTable, next: CardTable): string {
  const { my_seat: me } = next;
  return me !== null && next.status === 'active' && next.seats[me].away && !prev.seats[me]?.away ? AWAY_TEXT : '';
}

/**
 * One sentence for the polite live region: what changed between two versions
 * of a table (cards, bids, trump, contracts, a trick won, whose turn). The
 * viewer's own actions are not repeated.
 */
export function describeChange(prev: CardTable | null, next: CardTable): string {
  if (!prev || prev.code !== next.code) return '';
  const parts: string[] = [];
  const me = next.my_seat;
  if (prev.status === 'waiting' && next.status === 'active') parts.push('بدأت اللعبة');

  if (isTarneeb(next) && next.state) {
    const before = (prev.state as TarneebView | null)?.round;
    const after = next.state.round;
    const sameRound = before && before.dealer === after.dealer && (prev.state as TarneebView).match.round === next.state.match.round;
    const actions = after.actions.slice(sameRound ? before.actions.length : 0);
    for (const action of actions) {
      if (action.seat === me) continue;
      parts.push('pass' in action ? `${seatName(next, action.seat)}: باس` : `طلب ${seatName(next, action.seat)} ${action.value}`);
    }
    if (after.trump && (!sameRound || before.trump !== after.trump)) parts.push(`الطرنيب ${SUIT_NAME_AR[after.trump]}`);
  }
  if (isTrix(next) && next.state?.deal) {
    const { deal } = next.state;
    const before = (prev.state as TrixView | null)?.deal;
    if (!before || before.contract !== deal.contract) {
      parts.push(`الطلب ${CONTRACT_NAME[deal.contract]}، الملك ${seatName(next, next.state.king)}`);
    }
    if (isDoubling(prev) && !isDoubling(next)) parts.push(doublesText(deal.doubled.map(({ seat, card }) => ({ card: cardOf(card), name: seat === me ? null : seatName(next, seat) }))));
  }

  const prevPlays = trickPlays(prev);
  const nextPlays = trickPlays(next);
  const fresh = nextPlays.length >= prevPlays.length ? nextPlays.slice(prevPlays.length) : nextPlays;
  for (const play of fresh) {
    if (play.seat !== me) parts.push(`${seatName(next, play.seat)}: ${cardName(cardOf(play.card))}`);
  }

  const mine = next.legal?.doubles ?? [];
  if (mine.length > 0 && !prev.legal?.doubles.length) parts.push(doubleQuestion(mine.map(cardOf)));
  if (next.status === 'active' && next.turn === me && prev.turn !== me) parts.push('دورك');
  parts.push(awayText(prev, next));
  if (prev.status === 'active' && next.status !== 'active') parts.push(endText(next));
  return parts.filter(Boolean).join('، ');
}
