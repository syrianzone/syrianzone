import React from 'react';
import type { Suit } from '@/Domain/games/cards';
import SuitMark from '@/Domain/games/SuitMark';

/** Where the thirteen oranges hang, from the first to the last one home. */
const FRUIT: readonly [number, number][] = [
  [50, 58], [31, 47], [69, 49], [42, 33], [60, 31], [22, 60], [78, 62], [50, 45], [35, 64], [65, 66], [28, 33], [73, 35], [51, 19],
];

interface OrangeTreeProps {
  suit: Suit;
  /** Cards of its suit that are home, 0 to 13: each one is an orange. */
  count: number;
  /** For a picture: nothing moves while it is taken. */
  still?: boolean;
  className?: string;
}

/** A bitter orange tree in its pot, as in the yard of a house in Damascus. It grows with its suit. */
export default function OrangeTree({ suit, count, still = false, className = '' }: OrangeTreeProps): React.ReactElement {
  return (
    <svg viewBox="0 0 100 132" className={`sz-tree ${className}`} preserveAspectRatio="xMidYMax meet" aria-hidden="true">
      <ellipse cx="50" cy="127" rx="27" ry="4.5" fill="#0e3a52" opacity="0.18" />
      <path d="M47.5 104 C48 92 46.5 84 45 74 L55 74 C53.5 84 52 92 52.5 104Z" fill="#7a4a2b" />
      <g key={count} className={count > 0 && !still ? 'sz-tree__shaken' : undefined}>
        <g className="sz-tree__crown" style={{ '--grown': count / FRUIT.length } as React.CSSProperties}>
          <path
            d="M50 5C61 3 71 9 74 18 84 20 91 30 88 41 95 50 92 64 82 69 78 79 65 82 56 78 48 83 37 82 32 76 20 78 9 69 11 57 4 48 8 34 18 30 19 18 29 10 39 12 42 8 46 6 50 5Z"
            fill="#1f7a45"
          />
          <path d="M50 5C61 3 71 9 74 18 84 20 91 30 88 41 78 34 66 40 58 33 46 38 33 30 18 30 19 18 29 10 39 12 42 8 46 6 50 5Z" fill="#35a05c" />
          <path
            d="M27 24q6 1 7 6q-6 0-7-6M63 15q6 0 8 6q-7 1-8-6M80 44q2 6-3 9q-3-6 3-9M17 44q6 0 8 6q-7 1-8-6M55 60q6-2 9 3q-6 3-9-3M38 52q-1 6-7 7q0-7 7-7"
            fill="#7ccf7f"
          />
          {FRUIT.slice(0, count).map(([x, y], i) => (
            <g key={i} className={i === count - 1 && !still ? 'sz-tree__new' : undefined}>
              <circle cx={x} cy={y} r="6.6" fill="#f07c12" />
              <circle cx={x - 0.7} cy={y - 0.9} r="5.2" fill="#ff9d2e" />
              <circle cx={x - 2.4} cy={y - 2.6} r="1.4" fill="#ffd9a0" />
              <path d={`M${x} ${y - 6}q3.4-3.6 6.4-1.4q-2.8 3.2-6.4 1.4`} fill="#145c33" />
            </g>
          ))}
        </g>
      </g>
      <path d="M30 99H70L66 125Q65.6 127.500 63 127.500H37Q34.400 127.500 34 125Z" fill="#fbfaf4" />
      <path d="M30 99H70L69.200 104H30.800Z" fill="#1c6f98" />
      <path d="M33.400 121H66.600L66 125Q65.600 127.500 63 127.500H37Q34.400 127.500 34 125Z" fill="#1c6f98" />
      <svg x="42" y="104.500" width="16" height="16" color={suit === 'H' || suit === 'D' ? '#c02626' : '#17324d'}>
        <SuitMark suit={suit} />
      </svg>
    </svg>
  );
}
