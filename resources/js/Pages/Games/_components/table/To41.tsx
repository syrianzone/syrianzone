import React from 'react';
import { points } from '../../_lib/points';
import { TARGET_41 } from '../../_lib/tarneeb41';

/**
 * A score in طرنيب 41 over its road to 41, which is empty at zero and below. The
 * number is a new one each time, so it pops; the line stays, so it slides.
 */
export default function To41({ score }: { score: number }): React.ReactElement {
  return (
    <>
      <span key={score} className="sz-to41-score">
        {points(score)}
      </span>
      <span className="sz-to41" aria-hidden="true">
        <span style={{ transform: `scaleX(${Math.min(Math.max(score / TARGET_41, 0), 1)})` }} />
      </span>
    </>
  );
}
