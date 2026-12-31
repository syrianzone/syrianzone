import React from 'react';
import { RANK_LABEL, SUIT_NAME_AR, type Suit } from '@/Domain/games/cards';
import SuitMark from '@/Domain/games/SuitMark';
import { cn } from '@/Lib/utils';
import { LANE_POWERS, laneCardId, lanePlaces } from '../../_lib/trixLanes';
import { useSoundOn } from '../../_lib/useSoundOn';

const SUITS: Suit[] = ['S', 'H', 'C', 'D'];
const isRed = (suit: Suit) => suit === 'H' || suit === 'D';
const label = (power: number) => RANK_LABEL[power === 14 ? 1 : power];

interface LanesProps {
  laid: Partial<Record<Suit, number[]>>;
  /** The cards the player can lay now; their places light up. */
  mine: ReadonlySet<string>;
  onLay: (id: string) => void;
}

/**
 * The التركس contract: four lanes of thirteen places, the Jack's in a line
 * across all four. A lane shows what is down, and which card it takes next.
 */
export default function Lanes({ laid, mine, onLay }: LanesProps): React.ReactElement {
  useSoundOn(SUITS.reduce((sum, suit) => sum + (laid[suit]?.length ?? 0), 0), 'card');
  return (
    <div className="sz-lanes" role="group" aria-label="الطاولة">
      {SUITS.map((suit) => {
        const powers = laid[suit] ?? [];
        const places = lanePlaces(powers);
        const ranks = LANE_POWERS.filter((power) => places[power] === 'laid').map(label);
        return (
          <div key={suit} className="sz-lane">
            {/* The lane is a picture of the run; this is its text. */}
            <span className="sr-only">{`${SUIT_NAME_AR[suit]}: ${ranks.length > 0 ? ranks.join(' ') : 'لا شيء بعد'}`}</span>
            <SuitMark suit={suit} className="sz-lane__suit" />
            {LANE_POWERS.map((power) => {
              const id = laneCardId(suit, power);
              // A lit place is a second way to play a card, for a finger or a mouse;
              // the keyboard and a screen reader play it from the hand.
              const lay = mine.has(id) ? { onClick: () => onLay(id), role: 'presentation' } : {};
              return (
              <span
                key={power}
                aria-hidden="true"
                {...lay}
                style={{ '--place': 15 - power } as React.CSSProperties}
                className={cn(
                  'sz-lane__place',
                  `sz-lane__place--${places[power]}`,
                  places[power] === 'laid' && (isRed(suit) ? 'sz-card--red' : 'sz-card--black'),
                  power === powers.at(-1) && 'sz-lane__place--last',
                  mine.has(id) && 'sz-lane__place--mine',
                )}
              >
                {places[power] !== 'closed' && (
                  <>
                    {label(power)}
                    {places[power] === 'laid' && <SuitMark suit={suit} className="sz-lane__pip" />}
                  </>
                )}
              </span>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}
