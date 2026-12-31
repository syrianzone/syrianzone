import { useRef, useState, type PointerEvent, type RefObject } from 'react';
import type { Card } from '@/Domain/games/cards';
import { useCardFlight } from './cardFlight';
import { droppedOnTable, useCardDrag } from './useCardDrag';

interface HandPlay {
  /** The cards that may be played now. */
  legalIds: ReadonlySet<string>;
  /** The card picked on a touch screen, waiting for a second tap to play it. */
  selected: string | null;
  play: (card: Card) => void;
  tapCard: (card: Card) => void;
  startDrag: (event: PointerEvent, card: Card) => void;
  drag: ReturnType<typeof useCardDrag<Card>>['drag'];
  ghostRef: RefObject<HTMLDivElement | null>;
  departure: ReturnType<typeof useCardFlight>['departure'];
}

/**
 * The ways a card leaves the reader's hand at a table against the computer. On
 * a touch screen a tap only picks the card, raised and ringed, and a second tap
 * on it plays. A mouse click plays at once, and a drag onto the table plays too.
 */
export function useHandPlay(legal: readonly Card[], onPlay: (card: Card) => void): HandPlay {
  const legalIds = new Set(legal.map((card) => card.id));
  const [picked, setPicked] = useState<string | null>(null);
  const { depart, departure } = useCardFlight();
  // A drop can land after a render, so it reaches the current `play` by a ref.
  const playRef = useRef<(card: Card) => void>(() => {});
  const { drag, ghostRef, startDrag, isTouchPick } = useCardDrag<Card>({
    onDrop: (element, card, raised) => {
      if (droppedOnTable(element, raised)) playRef.current(card);
    },
  });

  const play = (card: Card) => {
    if (!legalIds.has(card.id)) return;
    setPicked(null);
    depart(card.id, ghostRef.current ?? document.querySelector(`.sz-tbl__hand [data-card="${card.id}"]`));
    onPlay(card);
  };
  playRef.current = play;

  const selected = picked !== null && legalIds.has(picked) ? picked : null;
  const tapCard = (card: Card) => {
    if (legalIds.has(card.id) && isTouchPick(selected === card.id)) setPicked(card.id);
    else play(card);
  };
  return { legalIds, selected, play, tapCard, startDrag, drag, ghostRef, departure };
}
