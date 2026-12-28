import React from 'react';
import { cn } from '@/Lib/utils';
import { TARGET, type Match } from '../../_lib/tawla/match';
import { ScorePortal } from '../HeaderPortal';
import { Glasses } from './Tea';

interface TawlaBarProps {
  names: readonly [string, string];
  match: Pick<Match, 'score' | 'turn' | 'phase'>;
  /** The board is open: whoever's turn it is stands out. */
  open: boolean;
}

/** Over the board: the glasses of tea each side has won. */
export function TawlaBar({ names, match: { score, turn, phase }, open }: TawlaBarProps): React.ReactElement {
  return (
    <ScorePortal>
      <div className="sz-tawla-bar">
        {([0, 1] as const).map((side) => (
          <div key={side} className={cn('sz-tawla-bar__side', side === 0 && 'sz-tawla-bar__side--ours', open && phase !== 'over' && phase !== 'start' && turn === side && 'sz-tawla-bar__side--turn')}>
            <b>{names[side]}</b>
            <Glasses won={score[side]} of={TARGET} />
            <span className="sr-only">{Math.min(score[side], TARGET)} من {TARGET}</span>
          </div>
        ))}
      </div>
    </ScorePortal>
  );
}
