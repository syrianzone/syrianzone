import React, { memo } from 'react';
import type { RiderMood } from '../../_lib/microbus/scene';
import { Portrait } from '../table/Face';
import { RIDER_LOOKS } from './riders';

interface PassengerProps extends Pick<React.SVGProps<SVGSVGElement>, 'x' | 'y' | 'width' | 'height'> {
  /** In `RIDERS`. */
  who: number;
  mood?: RiderMood;
}

/** Somebody on the bus, down to the shoulders. */
export const Passenger = memo(function Passenger({ who, mood = 'calm', ...place }: PassengerProps): React.ReactElement {
  return (
    <svg viewBox="5 3.4 38 44" overflow="visible" aria-hidden="true" {...place}>
      <Portrait look={RIDER_LOOKS[who]} mood={mood} wide />
    </svg>
  );
});
