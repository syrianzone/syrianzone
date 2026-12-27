import React from 'react';
import { points } from '../../_lib/points';
import { TARGET_41 } from '../../_lib/tarneeb41';

/** A score in طرنيب 41 over its road to 41, which is empty at zero and below. */
export default function To41({ score }: { score: number }): React.ReactElement {
  return (
    <>
      {points(score)}
      <span className="sz-to41" aria-hidden="true">
        <span style={{ transform: `scaleX(${Math.min(Math.max(score / TARGET_41, 0), 1)})` }} />
      </span>
    </>
  );
}
