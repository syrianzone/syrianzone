import React from 'react';
import { cn } from '@/Lib/utils';
import { castName } from '../../_lib/cast';
import { RIVALS, type Sitting } from '../../_lib/duelMatch';
import Face from '../table/Face';
import './duel.css';

interface RivalTrackProps {
  sitting: Sitting<unknown>;
  /** What the reader plays with. */
  mark: React.ReactNode;
  onChoose: (rival: number) => void;
}

/** The three to play against: a press calls one of them to the board, and the reader's mark lands on whoever was beaten. */
export default function RivalTrack({ sitting, mark, onChoose }: RivalTrackProps): React.ReactElement {
  return (
    <div className="sz-rivals" role="group" aria-label="الخصم">
      {RIVALS.map((face, i) => {
        const beaten = sitting.beaten.includes(i);
        const now = i === sitting.rival;
        return (
          <button
            key={face}
            type="button"
            aria-pressed={now}
            aria-label={`${castName(face)}${beaten ? '، خسر' : ''}`}
            title={castName(face)}
            onClick={() => onChoose(i)}
            className={cn('sz-rivals__one', now && 'sz-rivals__one--now')}
          >
            <Face seat={face} mood={beaten ? 'sad' : 'calm'} />
            {beaten && <span className="sz-rivals__mark">{mark}</span>}
          </button>
        );
      })}
    </div>
  );
}
