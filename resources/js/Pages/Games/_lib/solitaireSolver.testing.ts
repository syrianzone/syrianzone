// Finds a way through a deal, to tell the ones that can be won from the ones
// that cannot. It is not shipped: `solitaireDeals.ts` keeps its answers and
// `solitaireDeals.test.ts` asks it again.
//
// The stock turns over for ever. Drawn one at a time, every card of the stock and
// the waste can be reached at any moment: the solver holds them as one row and
// never counts a draw. Drawn by threes, only some of them come to the top, and
// which ones depends on how many lie on the waste, so it keeps that as well.
import { RANKS, isRed, type Card } from '@/Domain/games/cards';
import { topsToCome, type Deal } from './solitaire';

interface Column {
  hidden: Card[];
  up: Card[];
}

interface Position {
  home: Record<string, number>;
  columns: Column[];
  /** The stock and the waste, by threes in the order they are drawn. */
  open: Card[];
  /** How many of them lie on the waste. Always 0 when they are drawn one at a time. */
  drawn: number;
}

const SUITS = ['S', 'H', 'D', 'C'];

const fits = (moving: Card, onto: Card | undefined): boolean =>
  onto ? onto.rank === moving.rank + 1 && isRed(onto) !== isRed(moving) : moving.rank === RANKS;

/** The same position whichever way its columns are ordered. */
const keyOf = ({ home, columns, open, drawn }: Position): string =>
  [
    SUITS.map((suit) => home[suit]).join(','),
    open.map((card) => card.id).join(''),
    drawn,
    columns
      .map(({ hidden, up }) => `${hidden.length ? hidden.at(-1)!.id : ''}${hidden.length}:${up.map((card) => card.id).join('')}`)
      .sort()
      .join('|'),
  ].join('/');

/** A column without the cards from `index` on, its next card turned up. */
function without({ hidden, up }: Column, index: number): Column {
  if (index > 0 || hidden.length === 0) return { hidden, up: up.slice(0, index) };
  return { hidden: hidden.slice(0, -1), up: [hidden.at(-1)!] };
}

const swap = <T>(list: readonly T[], at: number, item: T): T[] => list.map((old, i) => (i === at ? item : old));

/** The cards that can be brought to the top of the waste, and what is left when one is played. */
function reachable({ open, drawn }: Position, turn: 1 | 3): { card: Card; left: Pick<Position, 'open' | 'drawn'> }[] {
  if (turn === 1) return open.map((card) => ({ card, left: { open: open.filter((other) => other !== card), drawn: 0 } }));
  return topsToCome(open.length, drawn, turn).map((at) => ({ card: open[at - 1], left: { open: open.filter((_, i) => i !== at - 1), drawn: at - 1 } }));
}

/** Everything that can be done from here, the most promising first. */
function* steps(from: Position, turn: 1 | 3): Generator<Position> {
  const { home, columns, open, drawn } = from;
  const row = { open, drawn };
  const stock = reachable(from, turn);
  const goesHome = (card: Card | undefined): card is Card => card !== undefined && home[card.suit] === card.rank - 1;
  const homeWith = (card: Card): Position['home'] => ({ ...home, [card.suit]: card.rank });

  for (const [i, column] of columns.entries()) {
    const last = column.up.at(-1);
    if (goesHome(last)) yield { home: homeWith(last), columns: swap(columns, i, without(column, column.up.length - 1)), ...row };
  }
  for (const { card, left } of stock) {
    if (goesHome(card)) yield { home: homeWith(card), columns, ...left };
  }
  // A whole run, when it turns a card up or empties a column for a king.
  const byDepth = columns.map((column, i) => ({ column, i })).sort((a, b) => b.column.hidden.length - a.column.hidden.length);
  for (const { column, i } of byDepth) {
    if (column.up.length === 0 || (column.hidden.length === 0 && column.up[0].rank === RANKS)) continue;
    for (const [j, target] of columns.entries()) {
      if (i === j || !fits(column.up[0], target.up.at(-1))) continue;
      yield { home, columns: swap(swap(columns, j, { ...target, up: [...target.up, ...column.up] }), i, without(column, 0)), ...row };
      if (!target.up.length) break;
    }
  }
  for (const { card, left } of stock) {
    for (const [j, target] of columns.entries()) {
      if (!fits(card, target.up.at(-1))) continue;
      yield { home, columns: swap(columns, j, { ...target, up: [...target.up, card] }), ...left };
      if (!target.up.length) break;
    }
  }
  // Part of a run, only to free the card above it for its suit.
  for (const [i, column] of columns.entries()) {
    for (let at = 1; at < column.up.length; at++) {
      if (!goesHome(column.up[at - 1])) continue;
      for (const [j, target] of columns.entries()) {
        if (i === j || !fits(column.up[at], target.up.at(-1))) continue;
        yield { home, columns: swap(swap(columns, j, { ...target, up: [...target.up, ...column.up.slice(at)] }), i, without(column, at)), ...row };
      }
    }
  }
}

/** Whether a way through was found within `limit` positions. False is «not found», not «impossible». Once every card lies open, the game sends the rest home. */
export function solves(deal: Deal, limit = 4_000): boolean {
  const turn = deal.by ?? 1;
  const start: Position = {
    home: { S: 0, H: 0, D: 0, C: 0 },
    columns: deal.tableau.map((cards) => ({ hidden: cards.filter((card) => !card.faceUp), up: cards.filter((card) => card.faceUp) })),
    // One at a time their order means nothing, but the search follows it, and so did the list it made.
    open: turn === 1 ? [...deal.stock] : deal.stock.toReversed(),
    drawn: 0,
  };
  const seen = new Set<string>([keyOf(start)]);
  const path = [steps(start, turn)];
  while (path.length > 0 && seen.size < limit) {
    const step = path[path.length - 1].next();
    if (step.done) {
      path.pop();
      continue;
    }
    const next = step.value;
    if (next.columns.every(({ hidden }) => hidden.length === 0)) return true;
    const key = keyOf(next);
    if (seen.has(key)) continue;
    seen.add(key);
    path.push(steps(next, turn));
  }
  return false;
}
