import React from 'react';
import type { Card } from '@/Domain/games/cards';
import { cn } from '@/Lib/utils';
import type { useCardFlight } from '../../_lib/cardFlight';
import { useSoundOn } from '../../_lib/useSoundOn';
import { SIDE, TrickSlot, type SeatPosition } from './TableParts';
import TrickCost, { trickWeight } from './TrickCost';

interface TableTrickProps {
  /** In reading order: opposite, left, right, then the player. */
  places: { position: SeatPosition; seatName: string; card?: Card }[];
  /** The place that took a finished trick. */
  winner: SeatPosition | null;
  /** The finished trick is sliding to its winner. */
  sweeping: boolean;
  large: boolean;
  /** A card worth slapping down: it cuts, or ends the hand. */
  slapped?: (card: Card) => boolean;
  /** تركس: the doubled cards of the deal. */
  doubled?: ReadonlySet<string>;
  /** Tricks the reader's side has, when this one is theirs. */
  taken?: number;
  departure?: ReturnType<typeof useCardFlight>['departure'];
  /** الكومبلكس: what the trick costs, for the middle of it. The dearer, the harder its cards come down. */
  cost?: number;
}

/** The four cards of a trick around the middle of the table. */
export default function TableTrick({ places, winner, sweeping, large, slapped, doubled, taken = 0, departure, cost }: TableTrickProps): React.ReactElement {
  const weight = cost === undefined ? 0 : trickWeight(cost);
  useSoundOn(sweeping, 'sweep', { value: taken, pan: winner ? SIDE[winner] : 0 });
  return (
    <div
      className={cn('sz-tbl__trick', winner && 'sz-tbl__trick--won', winner && sweeping && `sz-tbl__trick--to-${winner}`)}
      role="group"
      aria-label="الطاولة"
    >
      {places.map(({ position, seatName, card }) => (
        <TrickSlot
          key={position}
          position={position}
          seatName={seatName}
          card={card}
          win={winner === position}
          large={large}
          doubled={card && doubled?.has(card.id)}
          force={card && slapped?.(card) ? 1 : Math.max(weight, winner === position ? 0.45 : 0.15)}
          departure={position === 's' ? departure : undefined}
        />
      ))}
      {cost !== undefined && cost < 0 && <TrickCost points={cost} />}
    </div>
  );
}
