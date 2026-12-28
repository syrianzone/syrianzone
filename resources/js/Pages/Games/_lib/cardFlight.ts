import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react';

/** Whether the reader asked for less motion. Read at the moment something is about to move. */
export const prefersStill = (): boolean =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Where a card was on screen when it was played, waiting for its slot to pick it up. */
interface Departure {
  id: string;
  box: DOMRect;
}

interface CardFlight {
  /** Note a card's place just before it leaves the hand (or the finger). */
  depart: (id: string, element: Element | null) => void;
  departure: RefObject<Departure | null>;
}

/**
 * A played card travels from where it was to where it lands. The hand and the
 * trick are different elements, so the start is noted here on the way out and
 * the slot animates from it (`useLanding`).
 */
export function useCardFlight(): CardFlight {
  const departure = useRef<Departure | null>(null);
  const depart = useCallback((id: string, element: Element | null) => {
    departure.current = element && !prefersStill() ? { id, box: element.getBoundingClientRect() } : null;
  }, []);
  return { depart, departure };
}

/** Fly the element from the noted place when `id` is the card that left. */
export function useLanding(id: string | undefined, departure?: RefObject<Departure | null>): RefObject<HTMLDivElement | null> {
  const element = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const from = departure?.current;
    if (!from || !id || from.id !== id || !element.current) return;
    departure.current = null;
    const to = element.current.getBoundingClientRect();
    const x = from.box.left + from.box.width / 2 - (to.left + to.width / 2);
    const y = from.box.top + from.box.height / 2 - (to.top + to.height / 2);
    element.current.animate(
      [{ transform: `translate(${x}px, ${y}px) scale(${from.box.width / to.width})` }, { transform: 'none' }],
      { duration: 340, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    );
  }, [id, departure]);
  return element;
}
