import React from 'react';
import type { Card } from '@/Domain/games/cards';
import PlayingCard from '@/Domain/games/PlayingCard';
import { cn } from '@/Lib/utils';
import { cardOf } from '../../_lib/cardOnline';
import { Tapped } from '../start/GuideSteps';
import '../table.css';
import './players.css';
import './guide-art.css';

/** A card or two lying on the table, in a picture of the guide. */
export function Lying({ ids, doubled }: { ids: readonly string[]; doubled?: boolean }): React.ReactElement {
  return (
    <span className="sz-how__cards">
      {ids.map((id) => (
        <span key={id}>
          <PlayingCard card={cardOf(id) as Card} decorative large doubled={doubled} />
        </span>
      ))}
    </span>
  );
}

/** The card to play now. */
export function PlayIt({ id }: { id: string }): React.ReactElement {
  return (
    <Tapped>
      <Lying ids={[id]} />
    </Tapped>
  );
}

/** A number or a mark as a round key, `lit` when it is the one that counts. */
export function Chip({ lit, children }: { lit?: boolean; children: React.ReactNode }): React.ReactElement {
  return <span className={cn('sz-how__chip', lit && 'sz-how__chip--lit')}>{children}</span>;
}
