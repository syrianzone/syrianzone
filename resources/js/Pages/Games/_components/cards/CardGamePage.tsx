import React from 'react';

import type { CardGameSlug } from '@/Domain/cards/types';
import GamePage from '../GamePage';
import OnlineLobby from './OnlineLobby';

interface CardGamePageProps {
  game: CardGameSlug;
  rules: React.ReactNode;
  children: React.ReactNode;
}

/** /games/tarneeb, /games/trix, /games/ludo and /games/barsis: they share one online lobby. */
export default function CardGamePage({ game, rules, children }: CardGamePageProps): React.ReactElement {
  return (
    // Trix asks how to play first, partners or alone.
    <GamePage slug={game} scored={game !== 'trix'} rules={rules} lobby={<OnlineLobby game={game} />}>
      {children}
    </GamePage>
  );
}
