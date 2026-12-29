import { cardName, type Suit } from '@/Domain/games/cards';
import { cardOf, doubleQuestion, doublesText } from './cardOnline';
import { TABLE_NAMES } from './cast';
import { points } from './points';
import { CONTRACT_INFO, contractsOf, doublable, kingOf, trickCost, type TrixDeal, type TrixGame } from './trix';
import type { Double } from './useDoubling';

/** Seat 0 is the reader. */
const HUMAN = 0;
const SUITS: Suit[] = ['S', 'H', 'C', 'D'];

export const turnOf = (deal: TrixDeal) => (deal.contract === 'trix' ? deal.turn : deal.round.turn);

/** The doubled cards once every seat has said; until then nobody knows of any. */
export function doublesOf(deal: TrixDeal | null): Double[] {
  if (!deal || deal.contract === 'trix' || deal.phase === 'doubling') return [];
  return deal.doubled.map(({ seat, card }) => ({ seat, card: cardOf(card), held: deal.round.hands[seat].some(({ id }) => id === card) }));
}

/**
 * What changed at the table since the last state, as one sentence for the
 * polite live region: the contract, the doubled cards, the other seats' cards and passes, who took
 * each trick, who went out, and the player's turn. The player's own moves are
 * not repeated.
 */
export function describeTrix(prev: TrixGame | null, next: TrixGame): string {
  const names = TABLE_NAMES;
  const parts: string[] = [];

  if (next.complete) return prev?.complete ? '' : 'انتهت اللعبة';
  if (next.hands && kingOf(next) === HUMAN && !(prev?.hands && kingOf(prev) === HUMAN)) {
    return 'أنت الملك، اختر الطلب';
  }
  if (next.hands && next.remaining.length === contractsOf(next.options).length && !prev?.hands) return `مملكة ${names[kingOf(next)]}`;

  const deal = next.deal;
  if (!deal) return '';
  // The contracts of a kingdom are distinct, so kingdom + contract names a deal.
  const same = prev?.deal && prev.kingdom === next.kingdom && prev.deal.contract === deal.contract ? prev.deal : null;
  if (!same) parts.push(`الطلب ${CONTRACT_INFO[deal.contract].name}، الملك ${names[kingOf(next)]}`);

  if (deal.contract === 'trix') {
    const before = same?.contract === 'trix' ? same : null;
    if (before) {
      const mover = before.turn;
      if (mover !== HUMAN) {
        const laid = SUITS.flatMap((suit) =>
          (deal.layout.laid[suit] ?? []).slice((before.layout.laid[suit] ?? []).length).map((power) => ({ suit, power })),
        );
        if (laid.length > 0) {
          for (const { suit, power } of laid) {
            parts.push(`${names[mover]}: ${cardName({ suit, rank: power === 14 ? 1 : power })}`);
          }
        } else if (deal.turn !== before.turn) {
          parts.push(`${names[mover]} باس`);
        }
      }
      for (const seat of deal.out.slice(before.out.length)) {
        parts.push(seat === HUMAN ? 'أنهيتَ أوراقك' : `انتهت أوراق ${names[seat]}`);
      }
    }
  } else {
    const before = same && same.contract !== 'trix' ? same.round : null;
    const plays = (round: typeof deal.round) => [...round.history.flatMap((t) => t.plays), ...round.trick];
    for (const play of plays(deal.round).slice(before ? plays(before).length : 0)) {
      if (play.seat !== HUMAN) parts.push(`${names[play.seat]}: ${cardName(play.card)}`);
    }
    for (const trick of deal.round.history.slice(before?.history.length ?? 0)) {
      const taken = trick.winner === HUMAN ? 'الأكلة لك' : `الأكلة ل${names[trick.winner]}`;
      parts.push(deal.contract === 'complex' ? `${taken} ${points(trickCost(trick.plays, deal.doubled))}` : taken);
    }
  }

  const mine = doublable(deal, HUMAN);
  if (mine.length > 0) parts.push(doubleQuestion(mine));
  const said = same?.phase === 'doubling' && deal.phase !== 'doubling';
  if (said) parts.push(doublesText(doublesOf(deal).map(({ seat, card }) => ({ card, name: seat === HUMAN ? null : names[seat] }))));
  if (deal.phase === 'complete' && same?.phase !== 'complete') parts.push('انتهى الطلب');
  if (deal.phase === 'playing' && turnOf(deal) === HUMAN && (!same || said || turnOf(same) !== HUMAN)) parts.push('دورك');
  return parts.join('، ');
}
