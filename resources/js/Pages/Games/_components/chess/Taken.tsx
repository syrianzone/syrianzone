import React from 'react';
import type { Move, PieceSymbol } from 'chess.js';
import { cn } from '@/Lib/utils';
import { PIECE_NAME, other, type Colour } from '../../_lib/chess';
import { useChessAppearance } from '../../_lib/chessAppearance';
import { capturedMaterial } from '../../_lib/chessMaterial';
import ChessPiece from './ChessPiece';

interface TakenProps {
  /** Whoever took them. */
  side: Colour;
  place: 'near' | 'far';
  history: readonly Move[];
}

const KINDS: readonly PieceSymbol[] = ['q', 'r', 'b', 'n', 'p'];

/** What a player has taken, the big pieces first, and by how much they are ahead. */
export default function Taken({ side, place, history }: TakenProps): React.ReactElement {
  const [look] = useChessAppearance();
  const { pieces, advantage } = capturedMaterial(history, side);
  const kinds = KINDS.map((kind) => ({ kind, count: pieces.filter((piece) => piece === kind).length })).filter(({ count }) => count > 0);
  return (
    <div className={cn('sz-taken', `sz-taken--${place}`)}>
      {kinds.length > 0 && <span className="sr-only">{`أُكل: ${kinds.map(({ kind, count }) => `${PIECE_NAME[kind]}${count > 1 ? ` × ${count}` : ''}`).join('، ')}`}</span>}
      {kinds.map(({ kind, count }) => (
        <span key={kind} className="sz-taken__kind" aria-hidden="true">
          {Array.from({ length: count }, (_, i) => (
            <span key={i} className="sz-taken__one">
              <ChessPiece set={look.pieces} type={kind} colour={other(side)} />
            </span>
          ))}
        </span>
      ))}
      {advantage > 0 && (
        <bdi key={advantage} dir="ltr" className="sz-taken__more">
          +{advantage}
        </bdi>
      )}
    </div>
  );
}
