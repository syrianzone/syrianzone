import { SUIT_NAME_AR, cardName } from '@/Domain/games/cards';
import { TABLE_NAMES, toName } from './cast';
import type { TarneebRound } from './tarneeb';

const HUMAN = 0;
/** "to X", with the second person for the player. */
const took = (seat: number): string => (seat === HUMAN ? 'الأكلة لك' : `الأكلة ${toName(TABLE_NAMES[seat])}`);

const allPlays = (round: TarneebRound) => [...round.history.flatMap((trick) => trick.plays), ...round.trick];

/**
 * What changed at the table since the last state, as one sentence for the
 * polite live region: the AI seats' bids and cards, the trump, who took each
 * trick, and the player's turn. The player's own moves are not repeated.
 */
export function describeTarneeb(prev: TarneebRound | null, next: TarneebRound): string {
  const parts: string[] = [];
  // A new round starts with a new, empty auction.
  const fresh =
    !prev ||
    (next.auction.actions.length === 0 && next.auction !== prev.auction) ||
    next.history.length < prev.history.length;
  const base = fresh ? null : prev;
  if (fresh) parts.push('توزيع جديد');

  for (const action of next.auction.actions.slice(base?.auction.actions.length ?? 0)) {
    if (action.seat === HUMAN) continue;
    parts.push('pass' in action ? `${TABLE_NAMES[action.seat]}: باس` : `${TABLE_NAMES[action.seat]}: ${action.value}`);
  }
  if (next.flipped && !base) parts.push(`انكشفت ${cardName(next.flipped)}`);
  if (next.trump && next.trump !== base?.trump) parts.push(`الطرنيب ${SUIT_NAME_AR[next.trump]}`);
  for (const play of allPlays(next).slice(base ? allPlays(base).length : 0)) {
    if (play.seat !== HUMAN) parts.push(`${TABLE_NAMES[play.seat]}: ${cardName(play.card)}`);
  }
  for (const trick of next.history.slice(base?.history.length ?? 0)) parts.push(took(trick.winner));
  if (next.phase === 'complete' && base?.phase !== 'complete') parts.push('انتهى الدست');

  const yourTurn = next.turn === HUMAN && (base?.turn !== HUMAN || base?.phase !== next.phase);
  if (yourTurn) {
    if (next.phase === 'bidding') parts.push('دورك للطلب');
    else if (next.phase === 'trump') parts.push('اختر الطرنيب');
    else if (next.phase === 'playing') parts.push('دورك');
  }
  return parts.join('، ');
}
