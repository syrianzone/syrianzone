import React from 'react';
import { cn } from '@/Lib/utils';
import { playsOf, type Side } from '../../_lib/tawla/board';
import type { Throw } from '../../_lib/tawla/dice';
import { DieFace } from './art';

const FACES = [1, 2, 3, 4, 5, 6] as const;

interface DieProps {
  value: number;
  /** Who threw it: it comes from their side of the table. */
  side: Side;
  /** The second of two lands a little later, and a little turned. */
  second?: boolean;
  /** It has been played. */
  used?: boolean;
}

function Die({ value, side, second = false, used = false }: DieProps): React.ReactElement {
  return (
    <span className={cn('sz-tawla__die', side === 1 && 'sz-tawla__die--far', second && 'sz-tawla__die--second', used && 'sz-tawla__die--used')}>
      <span className={`sz-tawla__cube sz-tawla__cube--${value}`}>
        {FACES.map((face) => (
          <i key={face}>
            <DieFace value={face} />
          </i>
        ))}
      </span>
    </span>
  );
}

/** The two dice of a throw, on the side of whoever threw them. */
export function Dice({ dice, left, side }: { dice: Throw; left: readonly number[]; side: Side }): React.ReactElement {
  const [a, b] = dice;
  const twice = a === b;
  const played = playsOf(dice).length - left.length;
  return (
    <span className={cn('sz-tawla__dice', side === 1 && 'sz-tawla__dice--far')} aria-hidden="true">
      <Die value={a} side={side} used={twice ? played > 1 : !left.includes(a)} />
      <Die value={b} side={side} second used={twice ? played > 3 : !left.includes(b)} />
    </span>
  );
}

/** One die each, for who begins. */
export function Toss({ toss: [mine, theirs], settled }: { toss: Throw; settled: boolean }): React.ReactElement {
  return (
    <>
      <span className="sz-tawla__dice sz-tawla__dice--far" aria-hidden="true">
        <Die value={theirs} side={1} second used={settled && mine > theirs} />
      </span>
      <span className="sz-tawla__dice" aria-hidden="true">
        <Die value={mine} side={0} used={settled && theirs > mine} />
      </span>
    </>
  );
}
