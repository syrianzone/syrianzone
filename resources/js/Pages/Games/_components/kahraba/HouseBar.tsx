import React from 'react';
import { LIVES } from '../../_lib/kahraba/house';
import { ScorePortal } from '../HeaderPortal';
import BarScore from '../table/BarScore';
import { Candle } from './walls';

interface HouseBarProps {
  jobs: number;
  /** Candles that still burn. */
  lives: number;
  /** The most of this level. */
  best: number;
}

/** Over the house: what is done, the candles and the record. */
export function HouseBar({ jobs, lives, best }: HouseBarProps): React.ReactElement {
  return (
    <ScorePortal>
      <div className="sz-bar sz-kah__bar">
        <BarScore label="شغلات" value={jobs} still lamp />
        <span role="img" aria-label={`باقي ${lives} من ${LIVES} شمعات`} className="sz-kah__candles">
          {Array.from({ length: LIVES }, (_, i) => (
            <Candle key={i} out={i >= lives} />
          ))}
        </span>
        <BarScore label="أحسن رقم" value={Math.max(best, jobs)} still />
      </div>
    </ScorePortal>
  );
}
