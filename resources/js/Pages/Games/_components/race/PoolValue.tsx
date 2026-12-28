import React from 'react';
import { poolLabel, timesText } from '../../_lib/raceText';

/** A thrown value of «برسيس», and how many of it are left. */
export default function PoolValue({ value, count }: { value: number; count: number }): React.ReactElement {
  return (
    <>
      {poolLabel(value)}
      {count > 1 && (
        <>
          <small dir="ltr" aria-hidden="true">
            ×{count}
          </small>
          <span className="sr-only">، {timesText(count)}</span>
        </>
      )}
    </>
  );
}
