import { useChessEdition } from './edition';
import React from 'react';
import type { PieceSymbol } from 'chess.js';
import { cn } from '@/Lib/utils';
import type { Colour } from '../../_lib/chess';

// The piece set: simple geometric silhouettes drawn for this site, on a
// 45 × 45 grid. Fill and outline come from `.sz-chess-piece--w/--b` in
// Chess/styles.css, so a white piece reads on both square colours.

const BASE = 'M11.5 36.5h22a1.5 1.5 0 0 1 1.5 1.5v2.5H10V38a1.5 1.5 0 0 1 1.5-1.5Z';

const SHAPES: Record<PieceSymbol, React.ReactNode> = {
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
      <path d="M14 36.5c-1.2-5.6-3.5-8.8-3.5-12.2 0-3.2 2.6-5.3 5.7-5.3 3.1 0 5.2 2.1 6.3 4.6 1.1-2.5 3.2-4.6 6.3-4.6 3.1 0 5.7 2.1 5.7 5.3 0 3.4-2.3 6.6-3.5 12.2Z" />
      <path d="M21.3 3.5h2.4v4.3h3.8v2.4h-3.8v7.3h-2.4v-7.3h-3.8V7.8h3.8Z" />
      <path d={BASE} />
    </>
  ),
};

export default function ChessPiece({
  type,
  colour,
  className,
}: {
  type: PieceSymbol;
  colour: Colour;
  className?: string;
}) {
  const { edition } = useChessEdition();
  if (edition) return <edition.Piece type={type} colour={colour} className={className} />;

  return (
    <svg
      viewBox="0 0 45 45"
      aria-hidden
      focusable="false"
      className={cn('sz-chess-piece block h-full w-full', colour === 'w' ? 'sz-chess-piece--w' : 'sz-chess-piece--b', className)}
    >
      {SHAPES[type]}
    </svg>
  );
}
