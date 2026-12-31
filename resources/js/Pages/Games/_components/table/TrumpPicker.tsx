import React from 'react';
import { SUIT_NAME_AR, type Suit } from '@/Domain/games/cards';
import SuitMark from '@/Domain/games/SuitMark';
import { cn } from '@/Lib/utils';

/** Black and red take turns, as they do in the hand. */
const SUITS: Suit[] = ['S', 'H', 'C', 'D'];

interface TrumpPickerProps {
  disabled?: boolean;
  /** Online: the time left, beside the title. */
  clock?: React.ReactNode;
  onPick: (suit: Suit) => void;
}

/** The bidder names the trump: one large key a suit. */
export default function TrumpPicker({ disabled, clock, onPick }: TrumpPickerProps): React.ReactElement {
  return (
    <>
      <p className="flex items-center gap-2 text-lg">
        اختر الطرنيب
        {clock}
      </p>
      <div className="sz-tbl__suits">
        {SUITS.map((suit) => (
          <button
            key={suit}
            type="button"
            aria-label={SUIT_NAME_AR[suit]}
            disabled={disabled}
            onClick={() => onPick(suit)}
            className={cn('sz-tbl__suit', (suit === 'H' || suit === 'D') && 'sz-tbl__suit--red')}
          >
            <SuitMark suit={suit} />
          </button>
        ))}
      </div>
    </>
  );
}
