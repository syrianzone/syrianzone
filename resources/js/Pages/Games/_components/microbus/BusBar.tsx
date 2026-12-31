import React from 'react';
import { LIVES } from '../../_lib/microbus/ride';
import type { View } from '../../_lib/microbus/scene';
import { ScorePortal } from '../HeaderPortal';
import BarScore from '../table/BarScore';
import { Mirror } from './Things';

interface BusBarProps extends Pick<View, 'riders' | 'lives' | 'driver'> {
  /** The most of this level. */
  best: number;
  /** He has something to say on a ride. */
  riding?: boolean;
}

/** Over the bus: the passengers, the driver's mirror and the record. */
export function BusBar({ riders, lives, driver, best, riding = false }: BusBarProps): React.ReactElement {
  return (
    <ScorePortal>
      <div className="sz-bar sz-bus__bar">
        <BarScore label="ركّاب" value={riders} still lamp />
        <button type="button" data-place="mirror" disabled={!riding} aria-label={`الشوفير، باقي ${lives} من ${LIVES}`} className="sz-bus__mirror sz-bus__sounds">
          <Mirror lives={lives} mood={driver} />
        </button>
        <BarScore label="أحسن رقم" value={Math.max(best, riders)} still />
      </div>
    </ScorePortal>
  );
}
