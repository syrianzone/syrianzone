import React, { type CSSProperties } from 'react';
import type { RaceGameSlug } from '@/Domain/cards/types';
import { cn } from '@/Lib/utils';
import { PIECES } from '../../_lib/ludo';
import { poolGroups } from '../../_lib/raceText';
import type { Says } from '../../_lib/useBanter';
import Face, { type Mood } from '../table/Face';
import PoolValue from './PoolValue';
import RacePiece, { pieceColour } from './RacePiece';

export interface RaceSeat {
  name: string;
  /** A computer player's portrait. */
  face?: number;
  /** The reader's own seat. */
  me?: boolean;
  /** The reader's partner. */
  partner?: boolean;
  /** On the reader's side, two against two. */
  ours?: boolean;
  away?: boolean;
}

interface RacePlaceProps {
  game: RaceGameSlug;
  seat: RaceSeat;
  /** The set of pieces it plays. */
  look: number;
  /** Its corner of the board, counted from the reader's. */
  corner: number;
  home: number;
  turn: boolean;
  mood: Mood;
  says?: Says;
  /** Online: how much of the turn is left, 1 to 0. */
  fuse?: number;
  clock?: React.ReactNode;
  /** برسيس: what a player has thrown and not played yet. */
  values?: number[];
}

/** A player beside the board: who they are, and how many of their four pieces are home. */
export default function RacePlace({ game, seat, look, corner, home, turn, mood, says, fuse, clock, values = [] }: RacePlaceProps): React.ReactElement {
  const { name, face, me, partner, ours, away } = seat;
  return (
    <div className={cn('sz-place', `sz-place--${corner}`, turn && 'sz-place--turn', me && 'sz-place--me', ours && 'sz-place--ours')} style={{ '--own': pieceColour(game, look) } as CSSProperties}>
      <div className="sz-place__plate">
        <span className="sz-place__face" aria-hidden="true">
          {me ? <RacePiece game={game} look={look} /> : face === undefined ? name.charAt(0).toUpperCase() : <Face seat={face} mood={mood} />}
        </span>
        {fuse !== undefined && (
          <svg className="sz-place__fuse" viewBox="0 0 36 36" aria-hidden="true">
            <circle cx="18" cy="18" r="16" pathLength="1" style={{ strokeDashoffset: 1 - Math.min(1, fuse) }} />
          </svg>
        )}
        <span className="sz-place__words" dir="rtl">
          <span className="sz-place__name" dir="auto">
            {name}
            {clock}
          </span>
          <span className="sr-only">
            {partner && '، شريكك'}
            {face !== undefined && '، حاسوب'}، {home} من {PIECES}
          </span>
          {away ? (
            <span>غائب</span>
          ) : (
            <span className="sz-place__homes" aria-hidden="true">
              {Array.from({ length: PIECES }, (_, i) => (
                <i key={i} className={i < home ? 'sz-place__home sz-place__home--in' : 'sz-place__home'} />
              ))}
            </span>
          )}
        </span>
      </div>
      {values.length > 0 && (
        <span className="sz-place__values" dir="rtl">
          <span className="sr-only">الرمية</span>
          {poolGroups(values).map(({ value, count }) => (
            <span key={value}>
              <PoolValue value={value} count={count} />
            </span>
          ))}
        </span>
      )}
      {says && (
        <span key={says.key} className="sz-place__says" dir="rtl" aria-hidden="true" style={{ animationDuration: `${says.ms}ms` }}>
          {says.text}
        </span>
      )}
    </div>
  );
}
