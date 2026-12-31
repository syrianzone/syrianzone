import React from 'react';
import { CourtMark } from '@/Domain/games/SuitMark';
import { cn } from '@/Lib/utils';
import { TABLE_NAMES } from '../../_lib/cast';
import Face from './Face';

/** How long the table stops for a new kingdom (see `sz-crown-*` in trix.css). */
export const CROWNING_MS = 2000;

/** A seat of the reader's own table as a picture: a face, or «أنت» for the reader. */
export function SeatFace({ seat }: { seat: number }): React.ReactElement {
  return seat === 0 ? <span className="sz-you">{TABLE_NAMES[0]}</span> : <Face seat={seat} />;
}

/** Whoever has the kingdom, with the crown on. */
export function Crowned({ children, className }: { children: React.ReactNode; className?: string }): React.ReactElement {
  return (
    <span className={cn('sz-king', className)}>
      <span className="sz-king__face">{children}</span>
      <CourtMark rank={13} className="sz-king__crown" />
    </span>
  );
}

interface CrowningProps {
  /** The four seats in the order they have their kingdoms. */
  order: number[];
  /** Whose turn it is among them. */
  now: number;
}

/** A kingdom begins: the crown comes down on its owner, among those who had theirs and those who wait. */
export default function Crowning({ order, now }: CrowningProps): React.ReactElement {
  const king = order[now];
  return (
    <div className="sz-crowning">
      <Crowned className="sz-crowning__king">
        <SeatFace seat={king} />
      </Crowned>
      <div className="sz-crowning__words">
        <p className="sz-crowning__name">{king === 0 ? 'مملكتك' : `مملكة ${TABLE_NAMES[king]}`}</p>
        <div className="sz-crowning__order" aria-hidden="true">
          {order.map((seat, i) => (
            <span key={seat} className={cn('sz-king__face', i < now && 'sz-crowning__had', i === now && 'sz-crowning__now')}>
              <SeatFace seat={seat} />
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
