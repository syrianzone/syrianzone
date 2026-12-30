import React, { type CSSProperties } from 'react';
import { signedPoints } from '../../_lib/points';
import './trick-cost.css';

/** How bad a trick is, 0 for an empty one and 1 for the king with a queen and more. */
export const trickWeight = (points: number): number => Math.min(1, Math.max(0, (-points - 15) / 100));

/** الكومبلكس: what the trick on the table costs whoever takes it, among its four cards and heavier with each that counts. */
export default function TrickCost({ points }: { points: number }): React.ReactElement {
  return (
    <div className="sz-tbl__slot sz-cost" style={{ '--weight': trickWeight(points) } as CSSProperties}>
      <span className="sr-only" dir="rtl">
        ثمن الأكلة {signedPoints(points)}
      </span>
      <span key={points} className="sz-cost__points" aria-hidden="true">
        {signedPoints(points)}
      </span>
    </div>
  );
}
