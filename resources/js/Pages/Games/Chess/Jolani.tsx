import React from 'react';
import type { PieceSymbol } from 'chess.js';
import type { ChessGame, ChessSide } from '@/Domain/chess/types';
import { EditionContext } from '../_components/chess/edition';
import Index from './Index';
import Online from './Online';
import Commentary from './_jolani/Commentary';
import './_jolani/palace.css';

// Each transparent sheet has two rows of three pieces, king through pawn.
function Piece({ type, colour, className = '' }: { type: PieceSymbol; colour: ChessSide; className?: string }) {
  return <span aria-hidden className={`palace-piece palace-set--${colour} palace-piece--${type} ${className}`} />;
}

const edition = {
  title: 'شطرنج الجولاني',
  path: '/games/chess/jolani',
  className: 'palace',
  Commentary,
  Piece,
};

export default function Jolani({ game }: { game?: ChessGame | null }) {
  return (
    <EditionContext.Provider value={edition}>
      {game ? <Online key={game.code} game={game} /> : <Index />}
    </EditionContext.Provider>
  );
}
