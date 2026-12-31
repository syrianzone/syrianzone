import React from 'react';
import type { RaceGameSlug } from '@/Domain/cards/types';
import { cn } from '@/Lib/utils';
import { PIECES } from '../../_lib/ludo';
import RacePiece from './RacePiece';

interface RaceStandingsProps {
  game: RaceGameSlug;
  rows: { name: string; look: number; home: number; won: boolean }[];
}

/** Everyone's four pieces at the end: the ones that made it home, and the ones left on the way. */
export default function RaceStandings({ game, rows }: RaceStandingsProps): React.ReactElement {
  return (
    <ul className="sz-stand">
      {rows.map(({ name, look, home, won }) => (
        <li key={look} className={cn('sz-stand__row', won && 'sz-stand__row--won')}>
          <span dir="auto" className="sz-stand__name">
            {name}
          </span>
          <span className="sr-only">
            {home} من {PIECES}
          </span>
          <span className="sz-stand__pieces" aria-hidden="true">
            {Array.from({ length: PIECES }, (_, i) => (
              <span key={i} className={i < home ? undefined : 'sz-stand__left'}>
                <RacePiece game={game} look={look} />
              </span>
            ))}
          </span>
        </li>
      ))}
    </ul>
  );
}
