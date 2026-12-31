import React from 'react';
import { Chess } from 'chess.js';
import { cn } from '@/Lib/utils';
import type { Colour } from '../../_lib/chess';
import { useChessAppearance } from '../../_lib/chessAppearance';
import ChessPiece from './ChessPiece';

/** The board as the game left it, small, from the reader's side. */
export default function MiniBoard({ fen, orientation }: { fen: string; orientation: Colour }): React.ReactElement {
  const [look] = useChessAppearance();
  const cells = new Chess(fen).board().flat();
  return (
    <span className="sz-miniboard" data-chess-board={look.board} dir="ltr" aria-hidden="true">
      {(orientation === 'w' ? cells : cells.reverse()).map((piece, i) => (
        <span key={i} className={cn((Math.floor(i / 8) + i) % 2 ? 'sz-chess-sq--dark' : 'sz-chess-sq--light')}>
          {piece && <ChessPiece set={look.pieces} type={piece.type} colour={piece.color} />}
        </span>
      ))}
    </span>
  );
}
