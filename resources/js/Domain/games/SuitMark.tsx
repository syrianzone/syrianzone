import React from 'react';
import type { Suit } from './cards';

const PATH: Record<Suit, string> = {
  S: 'M12 1.8C8.2 6.6 2.4 9.6 2.4 14.2c0 2.9 2.2 4.8 4.7 4.8 1.6 0 3-.8 3.9-2-.2 2.2-1 3.9-2.6 5.2h7.2c-1.6-1.3-2.4-3-2.6-5.2.9 1.2 2.3 2 3.9 2 2.5 0 4.7-1.9 4.7-4.8C21.6 9.6 15.8 6.6 12 1.8Z',
  H: 'M12 21.4C5.4 16.4 2 12.8 2 8.5 2 5.3 4.4 3 7.2 3c2 0 3.8 1.1 4.8 3 1-1.9 2.8-3 4.8-3C19.6 3 22 5.3 22 8.5c0 4.3-3.4 7.9-10 12.9Z',
  D: 'M12 1.6c2.3 4 5 7.4 8.3 10.4-3.3 3-6 6.4-8.3 10.4C9.7 18.4 7 15 3.7 12 7 9 9.7 5.6 12 1.6Z',
  C: 'M12 2.2a4.5 4.5 0 0 0-3.9 6.8 4.6 4.6 0 1 0 2.8 7.8c-.2 2.2-1 4-2.6 5.3h7.4c-1.6-1.3-2.4-3.1-2.6-5.3a4.6 4.6 0 1 0 2.8-7.8A4.5 4.5 0 0 0 12 2.2Z',
};

interface SuitMarkProps {
  suit: Suit;
  className?: string;
}

/**
 * One suit, drawn. The characters ♠♥♦♣ look different on every phone (some
 * draw them as emoji), so the cards and the tables draw their own. Decorative:
 * the text beside it, or `SUIT_NAME_AR`, says the suit.
 */
export default function SuitMark({ suit, className }: SuitMarkProps): React.ReactElement {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true" focusable="false">
      <path d={PATH[suit]} />
    </svg>
  );
}

const PETAL = 'M12 11.2C8.7 9 8.4 4.4 12 1.6c3.6 2.8 3.3 7.4 0 9.6Z';

/** The picture on a court card: a tarboosh for the jack, jasmine for the queen, a crown for the king. */
export function CourtMark({ rank, className }: { rank: number; className?: string }): React.ReactElement {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true" focusable="false">
      {rank === 13 ? (
        <path d="M3.4 17.4 2 6.6l5.7 4.2L12 2.9l4.3 7.9L22 6.6l-1.4 10.8Zm.2 1.9h16.8v2.3H3.6Z" />
      ) : rank === 12 ? (
        <>
          {[0, 72, 144, 216, 288].map((turn) => (
            <path key={turn} d={PETAL} transform={`rotate(${turn} 12 12.6)`} />
          ))}
        </>
      ) : (
        <>
          <path d="M7.7 5.2c.1-1 .9-1.7 1.9-1.7h4.8c1 0 1.8.7 1.9 1.7l1.8 14.4c-3.9 1.7-8.3 1.7-12.2 0Z" />
          <path d="M12 3.4c4.6-2.2 8.6.2 8.9 4.9" fill="none" stroke="currentColor" strokeWidth="1.1" strokeLinecap="round" />
          <path d="M19.9 8.2h2l.6 5.4h-3.2Z" />
        </>
      )}
    </svg>
  );
}
