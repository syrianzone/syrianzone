import React from 'react';
import type { RaceGameSlug } from '@/Domain/cards/types';

const COWRIE =
  'M12 1c5.2 0 8.5 5 8.5 11s-3.3 11-8.5 11S3.5 18 3.5 12 6.8 1 12 1zm-.9 3.2c-1.3 4.6-1.5 11 .1 15.6.2.5 1.5.5 1.7 0 1.5-4.6 1.3-11 .1-15.6-.3-.7-1.7-.7-1.9 0zM6.4 8.3h3.2v1H6.4zm-.4 3.2h3.6v1H6zm.4 3.2h3.2v1H6.4zM14.4 8.3h3.2v1h-3.2zm0 3.2H18v1h-3.6zm0 3.2h3.2v1h-3.2z';
const DIE =
  'M5.5 2h13A3.5 3.5 0 0 1 22 5.5v13a3.5 3.5 0 0 1-3.5 3.5h-13A3.5 3.5 0 0 1 2 18.5v-13A3.5 3.5 0 0 1 5.5 2zm1.7 3.3a1.9 1.9 0 1 0 0 3.8 1.9 1.9 0 0 0 0-3.8zm9.6 0a1.9 1.9 0 1 0 0 3.8 1.9 1.9 0 0 0 0-3.8zM12 10.1a1.9 1.9 0 1 0 0 3.8 1.9 1.9 0 0 0 0-3.8zm-4.8 4.8a1.9 1.9 0 1 0 0 3.8 1.9 1.9 0 0 0 0-3.8zm9.6 0a1.9 1.9 0 1 0 0 3.8 1.9 1.9 0 0 0 0-3.8z';

/** What the game is thrown with, in one colour: a cowrie or a die. */
export default function RaceMark({ game, className }: { game: RaceGameSlug; className?: string }): React.ReactElement {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" fillRule="evenodd" className={className} aria-hidden="true">
      <path d={game === 'barsis' ? COWRIE : DIE} />
    </svg>
  );
}
