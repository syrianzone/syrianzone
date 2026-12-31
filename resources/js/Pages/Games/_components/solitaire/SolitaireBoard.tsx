import React, { useLayoutEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { RotateCcw } from 'lucide-react';
import PlayingCard from '@/Domain/games/PlayingCard';
import SuitMark from '@/Domain/games/SuitMark';
import { SUITS, SUIT_NAME_AR, type Card } from '@/Domain/games/cards';
import { canDraw, canMove, liftable, type Deal, type Destination, type Source } from '../../_lib/solitaire';
import { useCardDrag } from '../../_lib/useCardDrag';
import { useGlide } from '../../_lib/useGlide';
import type { SolitaireTable } from '../../_lib/useSolitaire';

/** Cards of the waste that can be seen, the last one on top. */
const FANNED = 3;

type Style = React.CSSProperties & Record<`--${string}`, string | number>;

const isAt = (from: Source, column: number, index: number): boolean => from.kind === 'tableau' && from.column === column && index >= from.cardIndex;

const keyOf = (to: Destination): string => (to.kind === 'foundation' ? `f${to.index}` : `t${to.column}`);

const placeOf = (key: string | undefined): Destination | null => {
  const at = Number(key?.slice(1));
  if (key?.startsWith('f')) return { kind: 'foundation', index: at };
  return key?.startsWith('t') ? { kind: 'tableau', column: at } : null;
};

/** How much of two boxes is the same, in square pixels. */
function shared(a: DOMRect, b: DOMRect): number {
  return Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
}

/** The place a held card lies over the most, of those that take it. */
function under(root: Element, held: Element, deal: Deal, from: Source): Destination | null {
  const box = held.getBoundingClientRect();
  let best: { to: Destination; area: number } | null = null;
  for (const pile of root.querySelectorAll<HTMLElement>('[data-drop]')) {
    const to = placeOf(pile.dataset.drop);
    if (!to || !canMove(deal, from, to)) continue;
    const area = shared(box, pile.getBoundingClientRect());
    if (area > (best?.area ?? 0)) best = { to, area };
  }
  return best && best.to;
}

interface SolitaireBoardProps {
  table: SolitaireTable;
  deal: Deal;
}

/** The cards: the stock and the waste, a place for each suit, and the seven columns. A tap sends a card where it goes; a drag puts it where the reader wants. */
export default function SolitaireBoard({ table, deal }: SolitaireBoardProps): React.ReactElement {
  const root = useRef<HTMLDivElement>(null);
  const { note, noteAt } = useGlide(root, '.sz-solo__stock');
  const { hint, stuck } = table;
  const hinted = typeof hint === 'object' ? hint : null;
  const target = hinted && keyOf(hinted.to);

  const { drag, ghostRef, startDrag } = useCardDrag<{ from: Source; run: Card[] }>({
    onDrop: (_, { from, run }) => {
      const held = ghostRef.current;
      if (!root.current || !held) return;
      const to = under(root.current, held.children[0], deal, from);
      note();
      noteAt(run.map((card) => card.id), Array.from(held.children));
      if (to) table.move(from, to);
    },
  });
  const lifted = drag?.payload.from;
  /** The card or key that was pressed. A card that moves is a new element in another pile, and the keyboard goes on from it. */
  const pressed = useRef<string | null>(null);
  const act = (what: () => void) => () => {
    pressed.current = document.activeElement?.closest<HTMLElement>('[data-card]')?.dataset.card ?? null;
    note();
    what();
  };
  useLayoutEffect(() => {
    if (!pressed.current || document.activeElement !== document.body) return;
    root.current?.querySelector<HTMLElement>(`button[data-card="${pressed.current}"]`)?.focus({ preventScroll: true });
  });

  const face = (card: Card, from: Source, extra = ''): React.ReactElement => (
    <PlayingCard
      key={stuck?.id === card.id ? `${card.id}-${stuck.key}` : card.id}
      card={card}
      large
      interactive
      hinted={hinted !== null && (from.kind === 'tableau' ? isAt(hinted.from, from.column, from.cardIndex) : hinted.from.kind === from.kind)}
      className={`${extra} ${stuck?.id === card.id ? 'sz-solo__stuck' : ''}`}
      onClick={act(() => table.tap(from))}
      onPointerDown={(event) => {
        const run = liftable(deal, from);
        if (run) startDrag(event, { from, run });
      }}
    />
  );

  /** One tap already sends a card home, so the second half of a double click must not send the card that was under it. */
  const oncePerCard = (event: React.MouseEvent): void => {
    if (event.detail > 1 && event.target instanceof Element && event.target.closest('.sz-card--face')) event.stopPropagation();
  };

  const waste = deal.waste.slice(-FANNED);
  return (
    <>
      <div ref={root} className="sz-solo__cards" onClickCapture={oncePerCard}>
        <div className="sz-solo__pack">
          <button
            type="button"
            onClick={act(table.draw)}
            disabled={!canDraw(deal)}
            aria-label={deal.stock.length > 0 ? `اسحب من المخزون، باقي ${deal.stock.length}` : 'اقلب المخزون من جديد'}
            className={`sz-solo__stock ${hint === 'draw' ? 'sz-solo__target' : ''}`}
          >
            {deal.stock.length > 0 ? (
              <span className="sz-card sz-card--back" style={{ '--thick': Math.min(3, Math.ceil(deal.stock.length / 8)) } as Style} />
            ) : (
              <span className="sz-solo__slot">{deal.waste.length > 0 && <RotateCcw aria-hidden="true" />}</span>
            )}
          </button>
          <div data-drop="waste" className="sz-solo__waste" role="group" aria-label="الأوراق المسحوبة">
            {waste.map((card, i) =>
              i === waste.length - 1 ? (
                face(card, { kind: 'waste' }, lifted?.kind === 'waste' ? 'sz-solo__lifted' : '')
              ) : (
                <PlayingCard key={card.id} card={card} large decorative />
              ),
            )}
          </div>
        </div>

        <div className="sz-solo__homes">
          {SUITS.map((suit, index) => {
            const pile = deal.foundations[index];
            const away = lifted?.kind === 'foundation' && lifted.index === index;
            return (
              <div key={suit} data-drop={`f${index}`} role="group" aria-label={`${SUIT_NAME_AR[suit]}: ${pile.length} من 13`} className={`sz-solo__home ${target === `f${index}` ? 'sz-solo__target' : ''}`}>
                <span className="sz-solo__slot">
                  <SuitMark suit={suit} />
                </span>
                {/* The card below stays in sight while the next one is on its way. */}
                {pile.slice(-2, -1).map((card) => (
                  <PlayingCard key={card.id} card={card} large decorative />
                ))}
                {pile.slice(-1).map((card) => face(card, { kind: 'foundation', index }, away ? 'sz-solo__lifted' : ''))}
              </div>
            );
          })}
        </div>

        <div className="sz-solo__columns">
          {deal.tableau.map((cards, column) => {
            const down = cards.findIndex((card) => card.faceUp);
            const hidden = down === -1 ? cards.length : down;
            return (
              <div
                key={column}
                data-drop={`t${column}`}
                role="group"
                aria-label={`العمود ${column + 1}${cards.length === 0 ? '، فاضي' : hidden > 0 ? `، ${hidden} مقلوبة` : ''}`}
                className={`sz-solo__column ${target === `t${column}` ? 'sz-solo__target' : ''}`}
                style={{ '--down': hidden, '--up': cards.length - hidden, '--col': column } as Style}
              >
                {cards.length === 0 && <span className="sz-solo__slot" />}
                {cards.map((card, i) =>
                  card.faceUp ? (
                    face(card, { kind: 'tableau', column, cardIndex: i }, lifted && isAt(lifted, column, i) ? 'sz-solo__lifted' : '')
                  ) : (
                    <div key={card.id} className="sz-card sz-card--back" aria-hidden="true" />
                  ),
                )}
              </div>
            );
          })}
        </div>
      </div>

      {drag &&
        createPortal(
          <div ref={ghostRef} className="sz-solo__held" style={{ left: drag.x, top: drag.y, width: drag.w, '--sz-card-w': `${drag.w}px` } as Style}>
            {drag.payload.run.map((card) => (
              <PlayingCard key={card.id} card={card} large decorative />
            ))}
          </div>,
          document.body,
        )}
    </>
  );
}
