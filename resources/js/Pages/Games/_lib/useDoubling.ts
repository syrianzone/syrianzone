import { useEffect, useState } from 'react';
import type { Card } from '@/Domain/games/cards';
import { useSoundOn } from './useSoundOn';

/** A doubled card everybody may see: whose it is, and whether that seat still holds it. */
export interface Double {
  seat: number;
  card: Card;
  held: boolean;
}

/** How long the doubled cards stand in the middle of the table (`sz-dbl-*` in doubling.css). */
const REVEAL_MS = 2_000;

interface Doubling {
  /** The doubled cards are being shown to the table; nobody plays until they go back to their hands. */
  revealing: boolean;
  /** Send them back now. */
  skip: () => void;
  /** Every doubled card of the deal by id, for the coin on it. */
  sealed: ReadonlySet<string>;
  /** The doubled cards that lie open in a seat's hand. */
  openAt: (seat: number) => Card[];
}

/**
 * The doubled cards of a deal, first shown together and then left open in the
 * hands that hold them. `deal` names the deal, and is null until everyone has
 * said. It is worked out while rendering, so nobody's turn shows in between, and
 * a page opened during a deal does not show them again. Online a card may already
 * be led (`started`), which ends the moment.
 */
export function useDoubling(deal: string | null, doubles: readonly Double[], started: boolean): Doubling {
  const [seen, setSeen] = useState(deal);
  const revealing = deal !== null && deal !== seen && doubles.length > 0 && !started;
  const skip = () => setSeen(deal);

  useEffect(() => {
    if (!revealing) {
      setSeen(deal);
      return;
    }
    const timer = window.setTimeout(() => setSeen(deal), REVEAL_MS);
    return () => window.clearTimeout(timer);
  }, [revealing, deal]);
  useSoundOn(revealing && deal, 'doubled', { value: doubles.length });

  return {
    revealing,
    skip,
    sealed: new Set(doubles.map(({ card }) => card.id)),
    openAt: (seat) => (revealing ? [] : doubles.filter((double) => double.held && double.seat === seat).map(({ card }) => card)),
  };
}
