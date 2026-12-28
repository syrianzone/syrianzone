// Finds a way through a deal, to tell the ones that can be won from the ones
// that cannot. It is not shipped: `solitaireDeals.ts` keeps its answers and
// `solitaireDeals.test.ts` asks it again.
//
// One card is drawn at a time and the stock turns over for ever, so every card
// of the stock and the waste can be reached at any moment: the solver holds them
// as one open row and never counts a draw.
import { RANKS, isRed, type Card } from '@/Domain/games/cards';
import type { Deal } from './solitaire';

interface Column {
  hidden: Card[];
  up: Card[];
}

interface Position {
  home: Record<string, number>;
  columns: Column[];
  open: Card[];
}

const SUITS = ['S', 'H', 'D', 'C'];

const fits = (moving: Card, onto: Card | undefined): boolean =>
  onto ? onto.rank === moving.rank + 1 && isRed(onto) !== isRed(moving) : moving.rank === RANKS;

/** The same position whichever way its columns are ordered. */
const keyOf = ({ home, columns, open }: Position): string =>
  [
    SUITS.map((suit) => home[suit]).join(','),
    open.map((card) => card.id).join(''),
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

/** Everything that can be done from here, the most promising first. */
function* steps({ home, columns, open }: Position): Generator<Position> {
  const goesHome = (card: Card | undefined): card is Card => card !== undefined && home[card.suit] === card.rank - 1;
  const homeWith = (card: Card): Position['home'] => ({ ...home, [card.suit]: card.rank });

  for (const [i, column] of columns.entries()) {
    const last = column.up.at(-1);
    if (goesHome(last)) yield { home: homeWith(last), columns: swap(columns, i, without(column, column.up.length - 1)), open };
  }
  for (const card of open) {
    if (goesHome(card)) yield { home: homeWith(card), columns, open: open.filter((other) => other !== card) };
  }
  // A whole run, when it turns a card up or empties a column for a king.
  const byDepth = columns.map((column, i) => ({ column, i })).sort((a, b) => b.column.hidden.length - a.column.hidden.length);
  for (const { column, i } of byDepth) {
    if (column.up.length === 0 || (column.hidden.length === 0 && column.up[0].rank === RANKS)) continue;
    for (const [j, target] of columns.entries()) {
      if (i === j || !fits(column.up[0], target.up.at(-1))) continue;
      yield { home, columns: swap(swap(columns, j, { ...target, up: [...target.up, ...column.up] }), i, without(column, 0)), open };
      if (!target.up.length) break;
    }
  }
  for (const card of open) {
    for (const [j, target] of columns.entries()) {
      if (!fits(card, target.up.at(-1))) continue;
      yield { home, columns: swap(columns, j, { ...target, up: [...target.up, card] }), open: open.filter((other) => other !== card) };
      if (!target.up.length) break;
    }
  }
  // Part of a run, only to free the card above it for its suit.
  for (const [i, column] of columns.entries()) {
    for (let at = 1; at < column.up.length; at++) {
      if (!goesHome(column.up[at - 1])) continue;
      for (const [j, target] of columns.entries()) {
        if (i === j || !fits(column.up[at], target.up.at(-1))) continue;
        yield { home, columns: swap(swap(columns, j, { ...target, up: [...target.up, ...column.up.slice(at)] }), i, without(column, at)), open };
      }
    }
  }
}

/** Whether a way through was found within `limit` positions. False is «not found», not «impossible». */
export function solves(deal: Deal, limit = 4_000): boolean {
  const start: Position = {
    home: { S: 0, H: 0, D: 0, C: 0 },
    columns: deal.tableau.map((cards) => ({ hidden: cards.filter((card) => !card.faceUp), up: cards.filter((card) => card.faceUp) })),
    open: [...deal.stock],
  };
  const seen = new Set<string>([keyOf(start)]);
  const path = [steps(start)];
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
    path.push(steps(next));
  }
  return false;
}
