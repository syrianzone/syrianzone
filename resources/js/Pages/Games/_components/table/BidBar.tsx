import React from 'react';
import { SUIT_NAME_AR, type Suit } from '@/Domain/games/cards';
import { TARNEEB_HAND } from '../../_lib/tarneeb';
import { ScorePortal } from '../HeaderPortal';
import BarScore from './BarScore';
import { TrumpDisc } from './FlipCard';
import To41 from './To41';
import TrickTrack from './TrickTrack';

interface BidBarProps {
  score: number;
  /** What the reader said, once they have. */
  bid: number | null;
  /** Tricks the reader took, and tricks that went to anybody else. */
  taken: number;
  gone: number;
  /** All the bids said so far, together. */
  said: number;
  /** Named by the flipped card, once it has been seen. */
  trump: Suit | null;
}

/**
 * The reader's own round in طرنيب 41: their tricks climbing to their bid while
 * everybody else's come from the other end, and how much of the thirteen the
 * table has asked for.
 */
export default function BidBar({ score, bid, taken, gone, said, trump }: BidBarProps): React.ReactElement {
  return (
    <>
      <p className="sr-only">{bid === null ? '' : `طلبك ${bid}، وأكلاتك ${taken}. مجموع الطلبات ${said}`}</p>
      <ScorePortal>
        <div className="sz-bar sz-bar--bids">
          <BarScore key={score} label="أنت" value={<To41 score={score} />} lamp />
          <BarScore
            key={trump}
            label="الطرنيب"
            value={
              <span className="sz-bar__trump">
                {trump && <TrumpDisc suit={trump} />}
                <span className="sr-only">{trump ? SUIT_NAME_AR[trump] : 'لم يُكشف بعد'}</span>
              </span>
            }
          />
          <TrickTrack ours={taken} theirs={gone} flag={bid === null ? null : { value: bid, ours: true }} />
          <BarScore label="الطلبات" value={`${said}/${TARNEEB_HAND}`} />
        </div>
      </ScorePortal>
    </>
  );
}
