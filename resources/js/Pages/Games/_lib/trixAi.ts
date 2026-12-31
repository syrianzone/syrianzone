// A Trix opponent. Three jobs: pick a contract when it owns the kingdom, say which
// of its cards it doubles, and play a card under whichever contract is running. The avoidance contracts share one
// policy — duck the trick, shed the contract's penalty card onto someone else —
// and the التركس contract has its own, aiming to empty the hand fast.
//
// `teams` (the شراكة mode) is what the partner-awareness is for: a partner who
// is already winning the trick is spared rather than fed a penalty card.

import { SUITS, type Card } from '@/Domain/games/cards';
import { groupBySuit, highest, lowest, power } from './cardGames/hand';
import { hasSuit, trickWinner, type Seat } from './cardGames/trick';
import { CONTRACTS, canDouble, cardCost, doublable, doubleCards, isPenalty, legalPlays, TRIX_PLAYERS, type Contract, type TrixDeal, type TrixOptions } from './trix';

type AvoidDeal = Exclude<TrixDeal, { contract: 'trix' }>;
type ShedDeal = Extract<TrixDeal, { contract: 'trix' }>;

const partnerOf = (seat: Seat): Seat => (seat + 2) % TRIX_PLAYERS;

/** The card to play, or null when there is nothing to do but pass (التركس only). */
export function choosePlay(deal: TrixDeal, seat: Seat, options: TrixOptions): Card | null {
  const legal = legalPlays(deal, seat);
  if (legal.length === 0) return null;

  if (deal.contract === 'trix') return shedPlay(deal, legal);
  if (deal.round.trick.length === 0) return leadAvoid(legal, deal.contract);
  if (deal.contract === 'complex') return followComplex(deal, seat, legal, options.teams);
  return followAvoid(deal, seat, legal, options.teams);
}

function leadAvoid(legal: Card[], contract: Contract): Card {
  const safe = legal.filter((card) => !isPenalty(card, contract));
  return lowest(safe.length > 0 ? safe : legal);
}

function followAvoid(deal: AvoidDeal, seat: Seat, legal: Card[], teams: boolean): Card {
  const { round, contract } = deal;
  const led = round.trick[0].card.suit;
  const current = trickWinner(round.trick, null);

  if (!hasSuit(round.hands[seat], led)) {
    if (teams && current.seat === partnerOf(seat)) return lowest(legal);
    const penalties = legal.filter((card) => isPenalty(card, contract));
    return penalties.length > 0 ? highest(penalties) : highest(legal);
  }

  const ducks = legal.filter((card) => !(card.suit === led && power(card) > power(current.card)));
  return lowest(ducks.length > 0 ? ducks : legal);
}

/** The card with the most of something. */
const most = (cards: Card[], of: (card: Card) => number): Card => cards.reduce((best, card) => (of(card) > of(best) ? card : best));

/**
 * الكومبلكس: every trick costs, and some cards cost far more, so a card is worth
 * giving away for its price and for its height. A partner who has the trick is
 * spared both the price and a trick they would not have had to take.
 */
function followComplex(deal: AvoidDeal, seat: Seat, legal: Card[], teams: boolean): Card {
  const { trick, players } = deal.round;
  const led = trick[0].card.suit;
  const current = trickWinner(trick, null);
  const price = (card: Card): number => -cardCost(card, 'complex');
  const cheap = (card: Card): number => power(card) - 10 * price(card);
  const spared = teams && current.seat === partnerOf(seat);

  const under = legal.filter((card) => card.suit !== led || power(card) < power(current.card));
  if (under.length > 0) return most(under, spared ? cheap : (card) => price(card) + 3 * power(card));
  // It has to go over. The last to play has the trick whatever goes in, so the highest is spent.
  return most(legal, trick.length === players - 1 ? cheap : (card) => -power(card) - price(card));
}

function shedPlay(deal: ShedDeal, legal: Card[]): Card {
  const groups = groupBySuit(deal.hands[deal.turn]);
  return legal
    .toSorted((a, b) => groups[b.suit].length - groups[a.suit].length || power(b) - power(a))[0];
}

/** Smaller cards of its own suit to play while the doubled card waits, and how soon another suit runs out. */
const SAFE_BEHIND = 3;
const ENOUGH_WITH_A_SHORT_SUIT = 2;

/**
 * Whether a card in this hand is likely to end with somebody else, so doubling it
 * pays. Measured over 24,000 deals of each contract played out by this file's own
 * players: a queen that passes goes to another seat 86 times in 100, the king 99.
 */
function worthDoubling(hand: Card[], card: Card): boolean {
  const suits = groupBySuit(hand);
  const behind = suits[card.suit].filter((other) => power(other) < power(card)).length;
  const shortest = Math.min(...SUITS.filter((suit) => suit !== card.suit).map((suit) => suits[suit].length));
  return behind >= SAFE_BEHIND || (behind >= ENOUGH_WITH_A_SHORT_SUIT && shortest <= 1);
}

/** The cards the computer doubles, by id. */
export function chooseDoubles(deal: TrixDeal, seat: Seat): string[] {
  if (deal.contract === 'trix') return [];
  const hand = deal.round.hands[seat];
  return doublable(deal, seat).filter((card) => worthDoubling(hand, card)).map((card) => card.id);
}

/** The computer seats say what they double. `reader`, when given, is left to say it themselves. */
export function doubleForComputers(deal: TrixDeal, reader?: Seat): TrixDeal {
  if (deal.phase !== 'doubling') return deal;
  return deal.asked
    .filter((seat) => seat !== reader)
    .reduce<TrixDeal>((next, seat) => doubleCards(next, seat, chooseDoubles(next, seat)), deal);
}

/** The twos and threes, the last cards to go down in التركس. */
const smallCards = (hand: Card[]): number => hand.filter((card) => power(card) <= 3).length;

/**
 * The contract the kingdom holder should name for this hand. With all five still to
 * name, التركس waits unless the hand has no small card at all: on points alone it
 * would open one kingdom in three.
 */
export function chooseContractFor(hands: Card[][], seat: Seat, remaining: Contract[]): Contract {
  const hand = hands[seat];
  const waits = remaining.length === CONTRACTS.length && smallCards(hand) > 0;
  const open = waits ? remaining.filter((contract) => contract !== 'trix') : remaining;
  return open.toSorted((a, b) => fit(hand, b) - fit(hand, a))[0];
}

/** What the thirteen cards of an ordinary hand add up to. */
const ORDINARY_HAND = 104;

/**
 * The points a hand is likely to bring its king over an ordinary hand under the
 * same contract, so a contract that always costs and one that always pays can be
 * compared. Measured over 24,000 deals (36,000 where cards are doubled) played out
 * by this file's own players: low cards duck, a queen in the hand is one more to
 * lose unless it is safe to double, diamonds and شيخ الكبة in the hand can be thrown
 * on somebody else, and the twos and threes go down last in التركس.
 * app/Support/Cards/TrixAi.php has the same numbers.
 */
export function fit(hand: Card[], contract: Contract): number {
  const above = hand.reduce((sum, card) => sum + power(card), 0) - ORDINARY_HAND;
  const safe = hand.filter((card) => canDouble(card, contract) && worthDoubling(hand, card));
  const doubled = safe.length;

  switch (contract) {
    case 'queens':
      return -1.3 * above - 9 * (hand.filter((card) => card.rank === 12).length - 1) + 34 * (doubled - 0.5);
    case 'diamonds':
      return -1.35 * above + 5 * (hand.filter((card) => card.suit === 'D').length - 3.25);
    case 'tricks':
      return -2 * above;
    case 'kingOfHearts':
      return -1.1 * above + (hand.some((card) => card.id === 'H13') ? 8 + 88 * doubled : -19);
    case 'complex': {
      // The same cards at once, measured over 60,000 deals. The king and the queens count apart: he is worth three of them.
      const king = safe.some((card) => card.id === 'H13');
      const queens = hand.filter((card) => card.rank === 12).length;
      const diamonds = hand.filter((card) => card.suit === 'D').length;
      const held = hand.some((card) => card.id === 'H13') ? -21 : 0;
      return -34 - 5.5 * above - 13 * (queens - 1) + 16 * (diamonds - 3.25) + held + (king ? 109 : 0) + 43 * (doubled - (king ? 1 : 0));
    }
    default:
      return 32 * (2 - smallCards(hand));
  }
}
