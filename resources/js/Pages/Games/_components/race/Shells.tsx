import React, { useEffect, useState, type CSSProperties } from 'react';
import { SHELLS, THROW_NAMES, THROW_STEPS, hasKhal } from '../../_lib/barsis';
import { playSound } from '../../_lib/gameSounds';
import { THROW_MS } from '../../_lib/raceMotion';
import { CowrieBack, CowrieMouth } from './Cowrie';

/** Where six shells come to rest, in shell widths from the middle, and how each lies. */
const REST = [
  [-1.75, -0.7, -24],
  [-0.35, -1.05, 14],
  [1.2, -0.75, 52],
  [-1.15, 0.75, 38],
  [0.4, 0.55, -8],
  [1.85, 0.7, -40],
] as const;
/** Which shells open first, so the same throw does not always look the same. */
const ORDERS = [
  [2, 0, 4, 1, 5, 3],
  [4, 1, 3, 5, 0, 2],
  [0, 5, 2, 3, 1, 4],
] as const;

/** One throw: six shells tumble across the cloth, some with their mouths up, and its name is called. */
function Throw({ up, turn }: { up: number; turn: number }): React.ReactElement {
  const order = ORDERS[turn % ORDERS.length];
  useEffect(() => playSound('shells', { force: hasKhal(up) ? 1 : 0 }), [up]);
  return (
    <div className="sz-throw">
      <p className="sz-throw__name" dir="rtl">
        {THROW_NAMES[up]}
        <span>
          {THROW_STEPS[up]}
          {hasKhal(up) && ' وخال'}
        </span>
      </p>
      <div className="sz-throw__shells">
        {Array.from({ length: SHELLS }, (_, i) => {
          const [x, y, lies] = REST[i];
          const open = order.indexOf(i as (typeof order)[number]) < up;
          return (
            <span key={i} className="sz-shell" style={{ '--x': x, '--y': y, '--lies': `${lies}deg`, '--late': `${i * 38}ms` } as CSSProperties}>
              <span className={open ? 'sz-shell__turn sz-shell__turn--open' : 'sz-shell__turn'}>
                <CowrieBack />
                <CowrieMouth />
              </span>
            </span>
          );
        })}
      </div>
    </div>
  );
}

/** Every throw of a turn, one after the other. */
export default function Shells({ ups }: { ups: number[] }): React.ReactElement {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (shown >= ups.length - 1) return;
    const timer = window.setTimeout(() => setShown(shown + 1), THROW_MS);
    return () => window.clearTimeout(timer);
  }, [shown, ups.length]);
  return (
    <div className="sz-shells" aria-hidden="true">
      <Throw key={shown} up={ups[shown]} turn={shown + ups.length} />
    </div>
  );
}
