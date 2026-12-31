// Klondike solitaire rules, free of React so they can be unit-tested and
// reused. The board is a plain value: every move returns a new `Deal`, which is
// what makes undo a one-line history array in the component.
//
// The card value and the deck come from the shared `cards` kit; this file is
// only the part that is specifically Klondike.

import { RANKS, SUITS, createDeck, isRed, shuffle, type Card, type Suit } from '@/Domain/games/cards';

export interface Deal {
  stock: Card[];
  waste: Card[];
  foundations: Card[][];
  /** Seven columns, left to right. */
  tableau: Card[][];
  /** How many cards leave the stock at once; one when nothing is said. */
  by?: 3;
}

export type Source =
  | { kind: 'waste' }
  | { kind: 'foundation'; index: number }
  | { kind: 'tableau'; column: number; cardIndex: number };

export type Destination = { kind: 'foundation'; index: number } | { kind: 'tableau'; column: number };

const isFace = (card: Card): boolean => card.faceUp;

/** The same row of numbers for the same seed, on every device (mulberry32). */
export function seeded(seed: number): () => number {
  let state = seed | 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t = (t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

export function createDeal(random: () => number = Math.random): Deal {
  const deck = shuffle(createDeck(), random);
  const tableau: Card[][] = [];
  let taken = 0;
  for (let col = 0; col < 7; col++) {
    const column: Card[] = [];
    for (let i = 0; i <= col; i++) {
      // Only the last card dealt to a column is face up.
      column.push({ ...deck[taken], faceUp: i === col });
      taken++;
    }
    tableau.push(column);
  }
  return {
    stock: deck.slice(taken).map((c) => ({ ...c, faceUp: false })),
    waste: [],
    foundations: [[], [], [], []],
    tableau,
  };
}

const top = (pile: Card[]): Card | undefined => pile[pile.length - 1];

/**
 * The cards a source would lift, or null when nothing can be lifted from it.
 * From a tableau column this is a run — the chosen card plus everything below
 * it — and every card in the run must already be face up.
 */
export function liftable(deal: Deal, from: Source): Card[] | null {
  if (from.kind === 'waste') {
    const card = top(deal.waste);
    return card && isFace(card) ? [card] : null;
  }
  if (from.kind === 'foundation') {
    const card = top(deal.foundations[from.index]);
    return card && isFace(card) ? [card] : null;
  }
  const column = deal.tableau[from.column];
  if (!column || from.cardIndex < 0 || from.cardIndex >= column.length) return null;
  const run = column.slice(from.cardIndex);
  return run.every(isFace) ? run : null;
}

/** Tableau stacks descend and alternate colour; only a King starts an empty one. */
function acceptsTableau(target: Card | undefined, moving: Card): boolean {
  if (!target) return moving.rank === RANKS;
  return target.rank === moving.rank + 1 && isRed(target) !== isRed(moving);
}

/** Each foundation belongs to one suit, in the order of `SUITS`, and builds up from its ace. */
const acceptsFoundation = (deal: Deal, index: number, moving: Card): boolean =>
  moving.suit === SUITS[index] && moving.rank === deal.foundations[index].length + 1;

export function canMove(deal: Deal, from: Source, to: Destination): boolean {
  const run = liftable(deal, from);
  if (!run || run.length === 0) return false;
  // A run can only be dropped as a whole, so it must land on a tableau column.
  const head = run[0];
  if (to.kind === 'foundation') return run.length === 1 && acceptsFoundation(deal, to.index, head);
  return acceptsTableau(top(deal.tableau[to.column]), head);
}

export function applyMove(deal: Deal, from: Source, to: Destination): Deal {
  const run = liftable(deal, from);
  if (!run || run.length === 0 || !canMove(deal, from, to)) return deal;

  const next: Deal = {
    ...deal,
    stock: deal.stock,
    waste: deal.waste,
    foundations: deal.foundations.map((p) => p.slice()),
    tableau: deal.tableau.map((col) => col.slice()),
  };
  const placed = run.map((c) => ({ ...c, faceUp: true }));

  if (from.kind === 'waste') next.waste = deal.waste.slice(0, -1);
  else if (from.kind === 'foundation') next.foundations[from.index] = deal.foundations[from.index].slice(0, -1);
  else {
    next.tableau[from.column] = deal.tableau[from.column].slice(0, from.cardIndex);
    // Exposing the next card is what makes a buried column playable again.
    const column = next.tableau[from.column];
    const uncovered = top(column);
    if (uncovered && !uncovered.faceUp) column[column.length - 1] = { ...uncovered, faceUp: true };
  }

  if (to.kind === 'foundation') next.foundations[to.index] = [...deal.foundations[to.index], ...placed];
  else next.tableau[to.column] = [...deal.tableau[to.column], ...placed];

  return next;
}

export function drawStock(deal: Deal): Deal {
  if (deal.stock.length > 0) {
    const rest = Math.max(0, deal.stock.length - (deal.by ?? 1));
    // Turned over one by one, so the last one drawn lies on top.
    const drawn = deal.stock.slice(rest).toReversed();
    return { ...deal, stock: deal.stock.slice(0, rest), waste: [...deal.waste, ...drawn.map((card) => ({ ...card, faceUp: true }))] };
  }
  if (deal.waste.length === 0) return deal;
  return {
    ...deal,
    stock: deal.waste
      .toReversed()
      .map((c) => ({ ...c, faceUp: false })),
    waste: [],
  };
}

/** Of `all` cards in the stock and the waste, `drawn` of them on the waste: which ones come to its top, counted from the first drawn, when nothing is played. */
export function topsToCome(all: number, drawn: number, by: number): number[] {
  const tops = new Set<number>(drawn > 0 ? [drawn] : []);
  for (const from of [drawn, 0]) {
    for (let at = from; at < all; ) tops.add((at = Math.min(at + by, all)));
  }
  return [...tops];
}

export const canDraw = (deal: Deal): boolean => deal.stock.length > 0 || deal.waste.length > 0;

export function isWon(deal: Deal): boolean {
  return deal.foundations.every((pile) => pile.length === RANKS);
}

export interface Move {
  from: Source;
  to: Destination;
}

/**
 * Every move worth making, for the hint button and the "no moves left" check.
 *
 * Two classes are filtered out. A pile never offers a move onto itself, and a
 * card is never offered from one foundation to another: shuffling an Ace into
 * the next empty foundation is legal under `canMove` but never useful, and
 * leaving those in would bury the real hints. The only genuine reason to take a
 * card back off a foundation is to return it to the tableau.
 */
export function availableMoves(deal: Deal): Move[] {
  const moves: Move[] = [];
  const sources: Source[] = [];

  const waste = top(deal.waste);
  if (waste && isFace(waste)) sources.push({ kind: 'waste' });

  deal.foundations.forEach((pile, index) => {
    const card = top(pile);
    if (card && isFace(card)) sources.push({ kind: 'foundation', index });
  });

  deal.tableau.forEach((column, columnIndex) => {
    column.forEach((_, cardIndex) => {
      const from: Source = { kind: 'tableau', column: columnIndex, cardIndex };
      if (liftable(deal, from) !== null) sources.push(from);
    });
  });

  for (const from of sources) {
    for (let index = 0; index < deal.foundations.length; index++) {
      if (from.kind === 'foundation') continue;
      const to: Destination = { kind: 'foundation', index };
      if (canMove(deal, from, to)) moves.push({ from, to });
    }
    for (let column = 0; column < deal.tableau.length; column++) {
      if (from.kind === 'tableau' && from.column === column) continue;
      const to: Destination = { kind: 'tableau', column };
      if (canMove(deal, from, to)) moves.push({ from, to });
    }
  }
  return moves;
}

const indexOf = (suit: Suit): number => SUITS.indexOf(suit);

const isSamePlace = (a: Destination, b: Destination): boolean =>
  a.kind === 'foundation' ? b.kind === 'foundation' && a.index === b.index : b.kind === 'tableau' && a.column === b.column;

const covers = (deal: Deal, { column, cardIndex }: { column: number; cardIndex: number }): Card | undefined => deal.tableau[column][cardIndex - 1];

/**
 * Where a tapped card goes: home first, then onto another card, and an empty
 * column last. `tried` is where it has been, the latest last: tapped again, a
 * card goes on to the next place, so every one can be reached without dragging.
 */
export function bestPlace(deal: Deal, from: Source, tried: readonly Destination[] = []): Destination | null {
  const run = liftable(deal, from);
  if (!run) return null;
  const home: Destination = { kind: 'foundation', index: indexOf(run[0].suit) };
  const columns = deal.tableau
    .map((cards, column) => ({ cards, column }))
    // A king that already stands on the cloth gains nothing by changing columns.
    .filter(({ cards, column }) => !(from.kind === 'tableau' && (from.column === column || (from.cardIndex === 0 && cards.length === 0))))
    .sort((a, b) => Number(a.cards.length === 0) - Number(b.cards.length === 0))
    .map(({ column }): Destination => ({ kind: 'tableau', column }));
  const lastTried = (to: Destination): number => tried.findLastIndex((past) => isSamePlace(past, to));
  const places = [...(from.kind === 'foundation' ? [] : [home]), ...columns].filter((to) => canMove(deal, from, to));
  return places.toSorted((a, b) => lastTried(a) - lastTried(b))[0] ?? null;
}

/** Whether a card that will come out of the stock, not only the one on top of the waste, has somewhere to go. */
function reachesFromStock(deal: Deal): boolean {
  const row = [...deal.waste, ...deal.stock.toReversed()];
  return topsToCome(row.length, deal.waste.length, deal.by ?? 1).some((at) => {
    const card = row[at - 1];
    const drawn: Deal = { ...deal, waste: [{ ...card, faceUp: true }] };
    return bestPlace(drawn, { kind: 'waste' }) !== null;
  });
}

/**
 * The most useful thing to do now: a card home, a hidden card turned up, a card
 * off the waste, a run moved for the card above it, or the next card of the
 * stock. Null when none of them helps.
 */
export function hintFor(deal: Deal): Move | 'draw' | null {
  const moves = availableMoves(deal);
  const cardOf = ({ from }: Move): Card | undefined => (from.kind === 'tableau' ? covers(deal, from) : undefined);
  const home = moves.find(({ to }) => to.kind === 'foundation');
  const turnsUp = moves
    .filter((move) => cardOf(move)?.faceUp === false)
    .sort((a, b) => (b.from.kind === 'tableau' ? b.from.cardIndex : 0) - (a.from.kind === 'tableau' ? a.from.cardIndex : 0))[0];
  const king = deal.tableau.some((column) => column.findIndex(isFace) > 0 && column.find(isFace)?.rank === RANKS) || top(deal.waste)?.rank === RANKS;
  const empties = moves.find(({ from, to }) => king && from.kind === 'tableau' && from.cardIndex === 0 && to.kind === 'tableau' && deal.tableau[to.column].length > 0);
  const waste = moves.find(({ from }) => from.kind === 'waste');
  const frees = moves.find((move) => {
    const above = cardOf(move);
    return above?.faceUp && acceptsFoundation(deal, indexOf(above.suit), above);
  });
  return home ?? turnsUp ?? empties ?? waste ?? frees ?? (reachesFromStock(deal) ? 'draw' : null);
}

/** With every card face up nothing can stop the rest: only the going home is left. */
export const isSettled = (deal: Deal): boolean => deal.tableau.every((column) => column.every(isFace));

/** The next card home on a settled board, the lowest first, from wherever it lies. */
export function sendNext(deal: Deal): Deal {
  if (!isSettled(deal) || isWon(deal)) return deal;
  const index = deal.foundations.reduce((low, pile, i) => (pile.length < deal.foundations[low].length ? i : low), 0);
  const id = deal.foundations[index].length + 1;
  const isNext = (card: Card): boolean => card.suit === SUITS[index] && card.rank === id;
  const card = [...deal.stock, ...deal.waste, ...deal.tableau.flat()].find(isNext);
  if (!card) return deal;
  const rest = (pile: Card[]): Card[] => pile.filter((other) => !isNext(other));
  return {
    ...deal,
    stock: rest(deal.stock),
    waste: rest(deal.waste),
    foundations: deal.foundations.map((pile, i) => (i === index ? [...pile, { ...card, faceUp: true }] : pile)),
    tableau: deal.tableau.map(rest),
  };
}

/** One thing done at the table, as it is kept to be done again. */
export type Step = Move | 'draw' | 'send';

/** The board after a step; the same board when the step is not allowed. */
export function takeStep(deal: Deal, step: Step): Deal {
  if (step === 'draw') return drawStock(deal);
  if (step === 'send') return sendNext(deal);
  return applyMove(deal, step.from, step.to);
}
