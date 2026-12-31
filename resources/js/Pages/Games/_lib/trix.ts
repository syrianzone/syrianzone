// Trix (تركس), the Levantine compendium game. Four players, no trump, and a
// session of twenty deals: four kingdoms (ممالك), each owned by one player, who
// picks the order of their five contracts (طلبات). Highest total wins.
//
// The four avoidance contracts reduce to the shared `avoidance.ts` round; the
// fifth, the positive التركس contract, is a domino layout from the Jacks in
// `shedding.ts`. This module is the part that is specifically Trix: the
// contracts, their scoring, and the kingdom structure.
//
// CONVENTIONS. The common rules are used: queens −25, diamonds −10, tricks −15,
// شيخ الكبة −75, and التركس paying +200/+150/+100/+50 by finish. A deal ends as
// soon as nothing left in it can cost anybody (شيخ الكبة once the king is taken),
// and the direction the kingdoms pass is seat order. Values that a table is likely
// to change (partnerships) are options.
//
// DOUBLING (التدبيل). In شيخ الكبة and البنات whoever holds the king, or a queen,
// may double it before the first card. Everyone chooses at once and the doubled
// cards are shown together. The taker of a doubled card pays twice and its plain
// value goes to the doubler, or to whoever led the trick when the doubler took it.
// So a deal always adds up to the same total, doubled or not.
//
// THE COMPLEX (الكومبلكس). The short match: four kingdoms of two contracts, the
// four avoidance contracts played as one and التركس. Every trick then costs all it
// holds at once, thirteen tricks are always played, and the king and the queens are
// doubled in one go. The rules are Jawaker's. Hearts may be led at any time: only
// شيخ الكبة on its own forbids it. Offline only: the online referee
// (app/Support/Cards/Trix.php) knows the classic match alone.

import { createDeck, shuffle, type Card, type Suit } from '@/Domain/games/cards';
import { createAvoidanceRound, legalPlays as avoidanceLegal, playCard as avoidancePlay, type AvoidanceRound } from './cardGames/avoidance';
import { emptyLayout, lay, legalCards, type ShedLayout } from './cardGames/shedding';
import { nextSeat, trickWinner, type Play, type Seat } from './cardGames/trick';

export const TRIX_PLAYERS = 4;
const TRIX_HAND = 13;
/** The layout's pivot: the Jack. */
const TRIX_PIVOT = 11;
/** What the first, second, third and last seat out are paid. */
export const TRIX_POSITION = [200, 150, 100, 50];

export type Contract = 'queens' | 'diamonds' | 'tricks' | 'kingOfHearts' | 'trix' | 'complex';
/** The five of a classic kingdom, which the online tables know too. */
export const CONTRACTS: Exclude<Contract, 'complex'>[] = ['queens', 'diamonds', 'tricks', 'kingOfHearts', 'trix'];
const COMPLEX_CONTRACTS: Contract[] = ['complex', 'trix'];

/** The contracts, with the table's own names, and the points one of its cards (or the first out, or the whole complex) brings. */
export const CONTRACT_INFO: Record<Contract, { name: string; kind: 'avoid' | 'shed'; worth: number }> = {
  queens: { name: 'البنات', kind: 'avoid', worth: -25 },
  diamonds: { name: 'الديناري', kind: 'avoid', worth: -10 },
  tricks: { name: 'اللطوش', kind: 'avoid', worth: -15 },
  kingOfHearts: { name: 'شيخ الكبة', kind: 'avoid', worth: -75 },
  trix: { name: 'التركس', kind: 'shed', worth: 200 },
  complex: { name: 'الكومبلكس', kind: 'avoid', worth: -500 },
};

export interface TrixOptions {
  /** شراكة (the players opposite are partners) or فردي (every player alone). */
  teams: boolean;
  /** كومبلكس: two contracts to a kingdom instead of five. */
  complex?: boolean;
}

export const DEFAULT_TRIX: TrixOptions = { teams: false };

/** What a king has to name in a match played this way. */
export const contractsOf = ({ complex }: TrixOptions): Contract[] => (complex ? COMPLEX_CONTRACTS : CONTRACTS);

/** A card its holder doubled before the first card of the deal, by id. */
export interface DoubledCard {
  seat: Seat;
  card: string;
}

interface TrixAvoidDeal {
  contract: Exclude<Contract, 'trix'>;
  round: AvoidanceRound;
  /** Seats holding a card they may double who have not said yet, from the king on. */
  asked: Seat[];
  doubled: DoubledCard[];
  phase: 'doubling' | 'playing' | 'complete';
}

interface TrixShedDeal {
  contract: 'trix';
  hands: Card[][];
  layout: ShedLayout;
  turn: Seat;
  /** Seats in the order they emptied their hand. */
  out: Seat[];
  phase: 'playing' | 'complete';
}

export type TrixDeal = TrixAvoidDeal | TrixShedDeal;

function dealHands(random: () => number = Math.random): Card[][] {
  const deck = shuffle(createDeck(), random).map((card) => ({ ...card, faceUp: true }));
  return Array.from({ length: TRIX_PLAYERS }, (_, seat) =>
    deck.slice(seat * TRIX_HAND, seat * TRIX_HAND + TRIX_HAND),
  );
}

/** Put a contract on already-dealt hands — the king sees the hand before choosing. */
function buildDeal(contract: Contract, hands: Card[][], leader: Seat): TrixDeal {
  if (contract === 'trix') {
    return { contract, hands, layout: emptyLayout(), turn: leader, out: [], phase: 'playing' };
  }
  const seats = Array.from({ length: TRIX_PLAYERS }, (_, i) => (leader + i) % TRIX_PLAYERS);
  const asked = seats.filter((seat) => hands[seat].some((card) => canDouble(card, contract)));
  return { contract, round: createAvoidanceRound(hands, leader), asked, doubled: [], phase: asked.length > 0 ? 'doubling' : 'playing' };
}

export function createDeal(contract: Contract, dealer: Seat, random: () => number = Math.random): TrixDeal {
  return buildDeal(contract, dealHands(random), dealer);
}

/** The cards a seat may play right now; empty when it is not their turn. */
export function legalPlays(deal: TrixDeal, seat: Seat): Card[] {
  if (deal.phase !== 'playing') return [];

  if (deal.contract === 'trix') {
    if (deal.turn !== seat) return [];
    return legalCards(deal.layout, deal.hands[seat], TRIX_PIVOT);
  }

  if (deal.round.turn !== seat) return [];
  // In شيخ الكبة a heart may not be led unless hearts are all the seat holds.
  return avoidanceLegal(deal.round, seat, deal.contract === 'kingOfHearts' ? 'H' : undefined);
}

/** Whether a contract is played for this one, by itself or among the others in الكومبلكس. */
const counts = (contract: Contract, one: Contract): boolean => contract === one || contract === 'complex';

/** What this card costs whoever takes it, as plain points. In اللطوش it is the trick that costs, not a card. */
export function cardCost(card: Card, contract: Contract): number {
  let cost = 0;
  if (card.rank === 12 && counts(contract, 'queens')) cost += CONTRACT_INFO.queens.worth;
  if (card.suit === 'D' && counts(contract, 'diamonds')) cost += CONTRACT_INFO.diamonds.worth;
  if (card.id === 'H13' && counts(contract, 'kingOfHearts')) cost += CONTRACT_INFO.kingOfHearts.worth;
  return cost;
}

/** What a trick costs before anything in it is counted. */
export const trickWorth = (contract: Contract): number => (counts(contract, 'tricks') ? CONTRACT_INFO.tricks.worth : 0);

/** Whether taking this card is what the contract makes you pay for. */
export const isPenalty = (card: Card, contract: Contract): boolean => cardCost(card, contract) < 0;

/** Only شيخ الكبة and the queens are ever doubled, where they count. */
export const canDouble = (card: Card, contract: Contract): boolean =>
  (card.id === 'H13' && counts(contract, 'kingOfHearts')) || (card.rank === 12 && counts(contract, 'queens'));

/** What a double adds: the king or the queen alone, not the diamond she also is in الكومبلكس. */
export const doubleWorth = (card: string): number => (card === 'H13' ? CONTRACT_INFO.kingOfHearts : CONTRACT_INFO.queens).worth;

/** The cards a seat may double now; empty once it has said, and for a seat that holds none. */
export function doublable(deal: TrixDeal, seat: Seat): Card[] {
  if (deal.phase !== 'doubling' || !deal.asked.includes(seat)) return [];
  return deal.round.hands[seat].filter((card) => canDouble(card, deal.contract));
}

/** A seat says which of its cards it doubles, or none; play begins once every seat asked has said. */
export function doubleCards(deal: TrixDeal, seat: Seat, cards: string[]): TrixDeal {
  const allowed = doublable(deal, seat).map((card) => card.id);
  if (deal.phase !== 'doubling' || allowed.length === 0) throw new Error('nothing to double');
  if (new Set(cards).size < cards.length || cards.some((id) => !allowed.includes(id))) throw new Error('not a card to double');

  const asked = deal.asked.filter((other) => other !== seat);
  const doubled = [...deal.doubled, ...cards.map((card) => ({ seat, card }))];
  return { ...deal, asked, doubled, phase: asked.length > 0 ? 'doubling' : 'playing' };
}

/** The trick is finished and no hand holds anything that can still cost a point. */
function isSettled(round: AvoidanceRound, contract: Contract): boolean {
  if (round.trick.length > 0) return false;
  return !round.hands.flat().some((card) => trickWorth(contract) < 0 || isPenalty(card, contract));
}

export function playCard(deal: TrixDeal, seat: Seat, card: Card): TrixDeal {
  if (deal.phase !== 'playing') throw new Error('the deal is over');
  if (!legalPlays(deal, seat).some((c) => c.id === card.id)) throw new Error(`illegal play ${card.id}`);

  if (deal.contract === 'trix') {
    const hands = deal.hands.map((hand, i) => (i === seat ? hand.filter((c) => c.id !== card.id) : hand));
    const out = hands[seat].length === 0 ? [...deal.out, seat] : deal.out;
    const complete = out.length >= TRIX_PLAYERS - 1;
    return {
      ...deal,
      hands,
      layout: lay(deal.layout, card, TRIX_PIVOT),
      out,
      turn: complete ? deal.turn : nextActive(seat, out),
      phase: complete ? 'complete' : 'playing',
    };
  }

  const round = avoidancePlay(deal.round, seat, card, deal.contract === 'kingOfHearts' ? 'H' : undefined);
  return { ...deal, round, phase: isSettled(round, deal.contract) ? 'complete' : 'playing' };
}

/** The التركس contract's only non-play action, legal only when nothing can be laid. */
export function pass(deal: TrixDeal, seat: Seat): TrixDeal {
  if (deal.contract !== 'trix' || deal.phase !== 'playing' || deal.turn !== seat) {
    throw new Error('not a passable turn');
  }
  if (legalPlays(deal, seat).length > 0) throw new Error('a card can still be laid');
  return { ...deal, turn: nextActive(seat, deal.out) };
}

function nextActive(seat: Seat, out: Seat[]): Seat {
  let next = nextSeat(seat, TRIX_PLAYERS);
  while (out.includes(next)) next = nextSeat(next, TRIX_PLAYERS);
  return next;
}

/** Points per seat for a finished deal; in the four avoidance contracts, also what a running one has cost so far. */
export function scoreDeal(deal: TrixDeal): number[] {
  if (deal.contract === 'trix') {
    const order = [...deal.out];
    if (order.length < TRIX_PLAYERS) {
      const last = [0, 1, 2, 3].find((seat) => !order.includes(seat));
      if (last !== undefined) order.push(last);
    }
    const points = [0, 0, 0, 0];
    order.forEach((seat, place) => {
      points[seat] = TRIX_POSITION[place] ?? 0;
    });
    return points;
  }

  const { round, contract, doubled } = deal;
  const points = round.collected.map((cards) => cards.reduce((sum, card) => sum + cardCost(card, contract), 0));
  for (const { winner } of round.history) points[winner] += trickWorth(contract);
  for (const { seat, card } of doubled) {
    const trick = round.history.find(({ plays }) => plays.some((play) => play.card.id === card));
    if (!trick) continue;
    points[trick.winner] += doubleWorth(card);
    points[trick.winner === seat ? trick.plays[0].seat : seat] -= doubleWorth(card);
  }
  return points;
}

/** What a running trick of الكومبلكس costs whoever has it now, doubles counted. */
export function trickCost(plays: readonly Play[], doubled: readonly DoubledCard[]): number {
  if (plays.length === 0) return 0;
  const taker = trickWinner([...plays], null).seat;
  const own = (seat: Seat): boolean => seat === taker && taker === plays[0].seat;
  return plays.reduce((sum, { card }) => {
    const double = doubled.find((one) => one.card === card.id);
    return sum + cardCost(card, 'complex') + (double && !own(double.seat) ? doubleWorth(card.id) : 0);
  }, trickWorth('complex'));
}

export interface TrixGame {
  options: TrixOptions;
  /** The seat dealt the 7♥, who opens the first kingdom. */
  firstKing: Seat;
  scores: number[];
  /** 0..3. */
  kingdom: number;
  /** Contracts left to choose in the current kingdom. */
  remaining: Contract[];
  /** The cards dealt and awaiting the king's contract choice. */
  hands: Card[][] | null;
  deal: TrixDeal | null;
  complete: boolean;
  history: { contract: Contract; king: Seat; points: number[] }[];
}

export const kingOf = (game: TrixGame): Seat => (game.firstKing + game.kingdom) % TRIX_PLAYERS;

export function createGame(options: TrixOptions = DEFAULT_TRIX, random: () => number = Math.random): TrixGame {
  // The first deal only decides who opens the first kingdom: whoever holds 7♥.
  const deck = shuffle(createDeck(), random);
  const firstKing = Math.floor(deck.findIndex((card) => card.id === 'H7') / TRIX_HAND);
  return {
    options,
    firstKing,
    scores: [0, 0, 0, 0],
    kingdom: 0,
    remaining: [...contractsOf(options)],
    hands: null,
    deal: null,
    complete: false,
    history: [],
  };
}

/** Deal the cards for the next contract; the king then picks one. */
export function beginDeal(game: TrixGame, random: () => number = Math.random): TrixGame {
  if (game.complete) throw new Error('the session is over');
  if (game.deal || game.hands) throw new Error('a deal is already open');
  return { ...game, hands: dealHands(random) };
}

/** The king names a contract for the dealt hand. */
export function chooseContract(game: TrixGame, contract: Contract): TrixGame {
  if (game.complete || game.deal) throw new Error('no contract to choose');
  if (!game.hands) throw new Error('no cards are dealt');
  if (!game.remaining.includes(contract)) throw new Error(`${contract} is not available`);
  return { ...game, hands: null, deal: buildDeal(contract, game.hands, kingOf(game)) };
}

/** Score the finished deal, then move to the next contract or kingdom. */
export function finishDeal(game: TrixGame): TrixGame {
  const deal = game.deal;
  if (!deal || deal.phase !== 'complete') throw new Error('the deal is not finished');

  const points = scoreDeal(deal);
  const scores = game.scores.map((score, seat) => score + points[seat]);
  const history = [...game.history, { contract: deal.contract, king: kingOf(game), points }];

  const remaining = game.remaining.filter((contract) => contract !== deal.contract);
  if (remaining.length > 0) {
    return { ...game, scores, remaining, deal: null, history };
  }

  const kingdom = game.kingdom + 1;
  const complete = kingdom >= TRIX_PLAYERS;
  return {
    ...game,
    scores,
    kingdom,
    complete,
    remaining: complete ? [] : [...contractsOf(game.options)],
    deal: null,
    history,
  };
}

/** The scoring units: partners when teams are on, otherwise every seat alone. */
function gameUnits(game: TrixGame): number[][] {
  return game.options.teams ? [[0, 2], [1, 3]] : [[0], [1], [2], [3]];
}

/** Cumulative totals per unit, and the winning unit (or null on a tie). */
export function standings(game: TrixGame): { totals: number[]; winner: number | null } {
  const totals = gameUnits(game).map((unit) => unit.reduce((sum, seat) => sum + game.scores[seat], 0));
  const best = Math.max(...totals);
  const leaders = totals.filter((total) => total === best);
  return { totals, winner: leaders.length === 1 ? totals.indexOf(best) : null };
}
