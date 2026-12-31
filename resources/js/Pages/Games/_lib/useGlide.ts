import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react';
import { prefersStill } from './cardFlight';

const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
/** A long way takes longer, but not by much: the player is already looking at the next card. */
const timeFor = (distance: number): number => Math.min(320, 150 + distance * 0.32);

interface Glide {
  /** Note where every card is, just before the board changes. */
  note: () => void;
  /** Some cards are held somewhere else, under a finger: they leave from there. */
  noteAt: (ids: readonly string[], held: readonly Element[]) => void;
}

/**
 * Cards glide from where they were to where the board now puts them, and a card
 * that has just been turned up turns over. A card changes its parent when it
 * moves, so the places are kept by the card and not by the element.
 *
 * `drawnFrom` is where a card that was not on the board comes from: the stock.
 */
export function useGlide(root: RefObject<HTMLElement | null>, drawnFrom: string): Glide {
  const places = useRef<Map<string, DOMRect> | null>(null);

  const note = useCallback(() => {
    if (!root.current || prefersStill()) return;
    const cards = root.current.querySelectorAll<HTMLElement>('[data-card]');
    places.current = new Map(Array.from(cards, (card) => [card.dataset.card ?? '', card.getBoundingClientRect()]));
  }, [root]);

  const noteAt = useCallback((ids: readonly string[], held: readonly Element[]) => {
    ids.forEach((id, i) => held[i] && places.current?.set(id, held[i].getBoundingClientRect()));
  }, []);

  // No dependency list on purpose: it runs after the render that moved the cards, whichever it is.
  useLayoutEffect(() => {
    const was = places.current;
    if (!was || !root.current) return;
    places.current = null;
    const stock = root.current.querySelector(drawnFrom)?.getBoundingClientRect();
    for (const card of root.current.querySelectorAll<HTMLElement>('[data-card]')) {
      const to = card.getBoundingClientRect();
      const from = was.get(card.dataset.card ?? '');
      const start = from ?? (card.closest('[data-drop="waste"]') ? stock : undefined);
      if (!start) {
        card.animate([{ transform: 'rotateY(90deg)' }, { transform: 'none' }], { duration: 200, delay: 110, easing: EASE, fill: 'backwards' });
        continue;
      }
      const x = start.left - to.left;
      const y = start.top - to.top;
      const distance = Math.hypot(x, y);
      if (distance < 1) continue;
      const turn = from ? '' : ' rotateY(90deg)';
      card.animate(
        [
          { transform: `translate(${x}px, ${y}px)${turn}`, zIndex: 30 },
          { transform: 'none', zIndex: 30 },
        ],
        { duration: timeFor(distance), easing: EASE },
      );
    }
  });

  return { note, noteAt };
}
