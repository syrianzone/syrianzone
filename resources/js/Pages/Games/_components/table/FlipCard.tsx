import React, { useEffect } from 'react';
import type { Card, Suit } from '@/Domain/games/cards';
import PlayingCard from '@/Domain/games/PlayingCard';
import SuitMark from '@/Domain/games/SuitMark';
import { cn } from '@/Lib/utils';
import { playSound } from '../../_lib/gameSounds';
import type { SeatPosition } from './TableParts';

/** When the card turns, when the trump comes out of it, and when the table goes on (see `sz-flip-*` in bids.css). */
const TURN_MS = 620;
const NAMED_MS = 860;
export const FLIP_MS = 1800;

/** The trump as a disc: it comes out of the flipped card and stays in the band. */
export function TrumpDisc({ suit, className }: { suit: Suit; className?: string }): React.ReactElement {
  return (
    <span className={cn('sz-trump', (suit === 'H' || suit === 'D') && 'sz-trump--red', className)}>
      <SuitMark suit={suit} />
    </span>
  );
}

interface FlipCardProps {
  card: Card;
  trump: Suit;
  /** Where the dealer sits: the card comes from there and goes back. */
  from: SeatPosition;
}

/** سوري 41: the dealer's last card turns over in the middle and the trump comes out of it. Said by the live region. */
export default function FlipCard({ card, trump, from }: FlipCardProps): React.ReactElement {
  useEffect(() => {
    const timers = [
      window.setTimeout(() => playSound('card', { force: 0.4 }), TURN_MS),
      window.setTimeout(() => playSound('named'), NAMED_MS),
    ];
    return () => timers.forEach(window.clearTimeout);
  }, []);
  return (
    <div className={`sz-flip sz-flip--${from}`} aria-hidden="true">
      <div className="sz-flip__card">
        <div className="sz-card sz-card--back" />
        <PlayingCard card={card} decorative />
      </div>
      <TrumpDisc suit={trump} className="sz-flip__trump" />
    </div>
  );
}
