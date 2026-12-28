import React from 'react';

/** How much of a step is drawn; the rest is the gap before the next. */
const DASH = 0.84;

interface BidRingProps {
  bid: number;
  taken: number;
}

/** A bid around the player who made it: a step for every trick, lit as they take them. */
export default function BidRing({ bid, taken }: BidRingProps): React.ReactElement {
  const lit = Math.min(taken, bid);
  const steps = (count: number): string => [...Array(count).fill(`${DASH} ${1 - DASH}`), `0 ${bid}`].join(' ');
  const step = { cx: 20, cy: 20, r: 18, pathLength: bid, fill: 'none', strokeWidth: 3.2, stroke: 'currentColor' } as const;
  return (
    <svg viewBox="0 0 40 40" aria-hidden="true" className={taken >= bid ? 'sz-ring sz-ring--made' : 'sz-ring'}>
      <circle {...step} className="sz-ring__bid" strokeDasharray={steps(bid)} />
      {lit > 0 && <circle key={lit} {...step} className="sz-ring__taken" strokeDasharray={steps(lit)} />}
    </svg>
  );
}
