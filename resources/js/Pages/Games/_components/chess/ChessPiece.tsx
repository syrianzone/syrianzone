import React from 'react';
import type { PieceSymbol } from 'chess.js';
import { cn } from '@/Lib/utils';
import type { Colour } from '../../_lib/chess';
import type { ChessAppearance } from '../../_lib/chessAppearance';
import './chess.css';

// Original silhouettes on a 64-unit grid. A shared baseline and edge weight
// keep the ranks aligned, including the shorter, narrower pawns.
function Foot({ narrow = false }: { narrow?: boolean }) {
  return (
    <g transform={narrow ? 'translate(6.4 0) scale(.8 1)' : undefined}>
      <path d="M13 49Q11 46 15 44H49Q53 46 51 49L55 54Q56 56 55 59H9Q8 56 9 54Z" />
      <path className="shade" d="M48 45H50L49 50L54 56V58H10V55H45L42 50Z" />
      <path className="line" d="M14 49H50" />
    </g>
  );
}

const MODERN: Record<PieceSymbol, React.ReactNode> = {
  p: (
    <>
      <path d="M19 45Q26 39 26 31A11.5 11.5 0 1 1 38 31Q38 39 45 45Z" />
      <path className="shade" d="M34 11A10 10 0 0 1 36 30Q36 38 42 45H34Q30 38 31 29Q44 23 34 11Z" />
      <path className="glint" d="M25 21Q25 16 30 15" />
      <path d="M24 30H40Q44 33 40 36H24Q20 33 24 30Z" />
      <path className="shade" d="M36 31H40Q42 33 40 35H34Z" />
      <Foot narrow />
    </>
  ),
  r: (
    <>
      <path d="M12 8H21V16H27V8H37V16H43V8H52V23L46 29L48 45H16L18 29L12 23Z" />
      <path className="shade" d="M48 9H51V22L45 28L47 44H37L39 28L44 22H14V19H48Z" />
      <path className="line" d="M13 23H51M18 29H46" />
      <path className="glint" d="M22 33L21.5 40" />
      <Foot />
    </>
  ),
  n: (
    <>
      <path d="M14 45Q16 38 26 32Q32 28 31 23L24 29L18 30L15 35Q13 37 10 35L6 31Q4 29 6 26L15 14L18 12L17 4Q23 5 27 10Q30 6 37 5L35 10Q49 12 54 28L50 27Q54 34 53 45Z" />
      <path className="shade" d="M33 11Q46 12 52 26L47 24Q52 32 52 44H39Q47 27 33 11ZM7 30L13 31L20 26L26 25L23 28L17 29L14 34L11 34Z" />
      <path className="line" d="M31 23Q33 28 26 32Q18 37 15 44M27 11Q40 13 42 30" />
      <path className="ink" d="M16.5 19L23 16Q22 23 16.5 19Z" />
      <circle className="ink" cx="11" cy="28" r="1.6" />
      <path className="glint" d="M29 36Q33 34 35 30" />
      <Foot />
    </>
  ),
  b: (
    <>
      <path d="M16 45Q24 38 25 33Q17 29 18 23Q19 17 29 10A4.4 4.4 0 1 1 35 10Q45 17 46 23Q47 29 39 33Q40 38 48 45Z" />
      <path className="shade" d="M34 12Q53 25 37 32Q38 39 45 44H34L32 32Q44 25 34 12Z" />
      <path className="line" d="M38.5 14L30 24" />
      <path className="glint" d="M23 25Q22 22 26 19" />
      <path d="M22 31H42Q46 34 42 37H22Q18 34 22 31Z" />
      <path className="shade" d="M37 32H42Q44 34 42 36H35Z" />
      <Foot />
    </>
  ),
  q: (
    <>
      <path d="M7 18L19 30L18 12L28 27L32 8L36 27L46 12L45 30L57 18L48 38L49 45H15L16 38Z" />
      <path className="shade" d="M34 36L45 30L54 21L47 38L48 44H38Z" />
      <path className="line" d="M16 38Q32 34 48 38" />
      <circle cx="7" cy="17" r="3.5" />
      <circle cx="17.5" cy="11.5" r="3.5" />
      <circle cx="32" cy="7" r="3.7" />
      <circle cx="46.5" cy="11.5" r="3.5" />
      <circle cx="57" cy="17" r="3.5" />
      <Foot />
    </>
  ),
  k: (
    <>
      <path d="M20.5 29C19.5 16 24.5 11 29.2 9.8A4.1 4.1 0 1 1 34.8 9.8C39.5 11 44.5 16 43.5 29Z" />
      <path className="shade" d="M33 10.8C38.5 11.8 42 15.8 41.5 28H34.5Q36 16 33 10.8Z" />
      <path d="M15 45Q14 39 10 34C1 21 17 12 27 22L32 28L37 22C47 12 63 21 54 34Q50 39 49 45Z" />
      <path className="shade" d="M46 19C55 20 59 26 53 34Q49 39 48 44H38L40 37Q54 26 46 19Z" />
      <path className="line" d="M32 28V36M14 39Q32 33 50 39" />
      <path className="glint" d="M13 29Q11 24 17 23" />
      <Foot />
    </>
  ),
};

// The original geometric set remains available as a compact alternative.
const BASE = 'M11.5 36.5h22a1.5 1.5 0 0 1 1.5 1.5v2.5H10V38a1.5 1.5 0 0 1 1.5-1.5Z';

const SIMPLE: Record<PieceSymbol, React.ReactNode> = {
  p: (
    <>
      <path d="M16.5 36.5c.3-5.5 2.2-10 4.5-12.5h3c2.3 2.5 4.2 7 4.5 12.5Z" />
      <circle cx="22.5" cy="17" r="5.5" />
      <path d={BASE} />
    </>
  ),
  r: (
    <>
      <path d="M15 36.5l1.5-15h12l1.5 15Z" />
      <path d="M13.5 21.5V11h4v3.5h3V11h4v3.5h3V11h4v10.5Z" />
      <path d={BASE} />
    </>
  ),
  n: (
    <>
      <path d="M15.5 36.5c0-5.5 2.6-8.6 5.4-11.7-2.6 1.4-5 2.2-7 1.2-1.7-.9-1.6-3-.3-4.6l6-7.4c.9-2.2 2-4.1 3.4-5.8l1.4 3.1c6.1 1.4 9.9 7.4 9.9 14.5v10.7Z" />
      <circle cx="21.5" cy="16" r="1.2" className="sz-chess-piece__detail-dot" />
      <path d={BASE} />
    </>
  ),
  b: (
    <>
      <path d="M16 36.5c0-5.5 2.4-8.8 6.5-10.3 4.1 1.5 6.5 4.8 6.5 10.3Z" />
      <path d="M22.5 9.5c-4.6 3.6-7 7.6-7 11.2 0 3.4 3 5.8 7 5.8s7-2.4 7-5.8c0-3.6-2.4-7.6-7-11.2Z" />
      <circle cx="22.5" cy="7.5" r="2.3" />
      <path d="M24.8 14.5l-3.8 4.5" className="sz-chess-piece__detail" />
      <path d={BASE} />
    </>
  ),
  q: (
    <>
      <path d="M13.5 36.5L11 19.5l5.8 8.4 1.8-12.4 3.9 11.2 3.9-11.2 1.8 12.4 5.8-8.4-2.5 17Z" />
      <circle cx="11" cy="17.5" r="2.2" />
      <circle cx="18.6" cy="13.3" r="2.2" />
      <circle cx="22.5" cy="11.8" r="2.2" />
      <circle cx="26.4" cy="13.3" r="2.2" />
      <circle cx="34" cy="17.5" r="2.2" />
      <path d={BASE} />
    </>
  ),
  k: (
    <>
      <path d="M15.5 25c-.5-8.5 2.2-12 5.1-13a2.8 2.8 0 1 1 3.8 0c2.9 1 5.6 4.5 5.1 13Z" />
      <path d="M14 36.5c-1.2-5.6-3.5-8.8-3.5-12.2 0-3.2 2.6-5.3 5.7-5.3 3.1 0 5.2 2.1 6.3 4.6 1.1-2.5 3.2-4.6 6.3-4.6 3.1 0 5.7 2.1 5.7 5.3 0 3.4-2.3 6.6-3.5 12.2Z" />
      <path d={BASE} />
    </>
  ),
};

export default function ChessPiece({
  type,
  colour,
  set = 'pearl',
  className,
}: {
  type: PieceSymbol;
  colour: Colour;
  set?: ChessAppearance['pieces'];
  className?: string;
}) {
  return (
    <svg
      viewBox={set === 'simple' ? '0 0 45 45' : '0 0 64 64'}
      data-chess-set={set}
      aria-hidden
      focusable="false"
      className={cn('sz-chess-piece block h-full w-full', colour === 'w' ? 'sz-chess-piece--w' : 'sz-chess-piece--b', className)}
    >
      {set === 'simple' ? SIMPLE[type] : MODERN[type]}
    </svg>
  );
}

/** The knight in one colour: the game's drawing on the picture of a result. */
export function KnightMark(): React.ReactElement {
  return (
    <svg viewBox="0 0 64 64" fill="currentColor" aria-hidden="true">
      <path
        fillRule="evenodd"
        d="M14 45Q16 38 26 32Q32 28 31 23L24 29L18 30L15 35Q13 37 10 35L6 31Q4 29 6 26L15 14L18 12L17 4Q23 5 27 10Q30 6 37 5L35 10Q49 12 54 28L50 27Q54 34 53 45ZM16.5 19L23 16Q22 23 16.5 19Z"
      />
      <path d="M13 49Q11 47 15 47H49Q53 47 51 49L55 54Q56 56 55 59H9Q8 56 9 54Z" />
    </svg>
  );
}
