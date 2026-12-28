import React from 'react';
import { cn } from '@/Lib/utils';
import { points, signedPoints } from '../../_lib/points';
import './scores.css';

interface DealScoresProps {
  /** `brought` is null when no deal has just ended. */
  rows: {
    name: string;
    /** What the points are for: tricks taken of the bid. */
    took?: string;
    brought: number | null;
    total: number;
  }[];
  /** Partners stand together: the first two, then the other two. */
  pairs?: boolean;
}

/** What a deal did to each side: the points it brought, and where they stand now. */
export default function DealScores({ rows, pairs = false }: DealScoresProps): React.ReactElement {
  const best = Math.max(...rows.map((row) => row.total));
  return (
    <dl className={cn('sz-scores', rows.length > 2 && 'sz-scores--alone', pairs && 'sz-scores--pairs')}>
      {rows.map(({ name, took, brought, total }, i) => (
        <div key={i} className={total === best ? 'sz-scores__side sz-scores__side--first' : 'sz-scores__side'}>
          <dt dir="auto">{name}</dt>
          {took && (
            <dd className="sz-scores__took">
              <bdi dir="ltr">{took}</bdi>
            </dd>
          )}
          {brought !== null && (
            <dd className="sz-scores__points">
              <bdi dir="ltr">{signedPoints(brought)}</bdi>
            </dd>
          )}
          <dd className="sz-scores__total">
            <span className="sr-only">المجموع </span>
            <bdi dir="ltr">{points(total)}</bdi>
          </dd>
        </div>
      ))}
    </dl>
  );
}
