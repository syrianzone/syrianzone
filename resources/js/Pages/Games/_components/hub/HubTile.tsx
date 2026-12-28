import React from 'react';
import { Link } from '@inertiajs/react';
import { Clock, Play, Trophy, Users } from 'lucide-react';
import { gameBySlug, gameEntryHref } from '@/Domain/games/games';
import { cn } from '@/Lib/utils';
import type { HubFact } from '../../_lib/hubFacts';
import { openWorld } from './openWorld';
import { SCENES, type WorldSlug } from './scenes';

const FACTS = { going: Play, wins: Trophy, best: Trophy, time: Clock } as const;

interface HubTileProps {
  slug: WorldSlug;
  tall: boolean;
  /** What this device knows about the game, once it has been asked. */
  fact: HubFact | undefined;
}

/** One game: a window into the place it is played in, and the way there. */
export default function HubTile({ slug, tall, fact }: HubTileProps): React.ReactElement {
  const game = gameBySlug(slug);
  const Icon = fact && FACTS[fact.kind];
  return (
    <Link
      href={gameEntryHref(game)}
      {...openWorld(slug)}
      className={cn('sz-hub__tile sz-world', `sz-world--${slug} sz-hub__tile--${slug}`, tall && 'sz-hub__tile--tall')}
    >
      <span className="sz-hub__scene" dir="ltr" aria-hidden="true">
        {SCENES[slug]}
      </span>
      <span className="sz-hub__foot">
        <span className="sz-hub__title">{game.title}</span>
        {game.online && (
          <span className="sz-hub__online">
            <Users aria-hidden="true" />
            <span className="sr-only">لعب مع صديق</span>
          </span>
        )}
        {fact && Icon && (
          <span className={cn('sz-hub__fact', fact.kind === 'going' && 'sz-hub__fact--going')}>
            <Icon aria-hidden="true" />
            <span className={fact.kind === 'going' ? undefined : 'sr-only'}>{fact.name}</span>
            {fact.value && <b dir="ltr">{fact.value}</b>}
          </span>
        )}
      </span>
    </Link>
  );
}
