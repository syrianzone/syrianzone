import { createContext, useContext, type ComponentType } from 'react';
import type { Move, PieceSymbol } from 'chess.js';
import { CHESS_LOBBY_PATH, chessGamePath } from '@/Domain/chess/api';
import type { ChessGame, ChessSide } from '@/Domain/chess/types';

export interface CommentaryProps {
  history: readonly Move[];
  ending?: ChessGame['end_reason'];
  lobby?: boolean;
  waiting?: boolean;
  drawOffer?: boolean;
}

interface ChessEdition {
  title: string;
  path: string;
  className: string;
  Commentary: ComponentType<CommentaryProps>;
  Piece: ComponentType<{ type: PieceSymbol; colour: ChessSide; className?: string }>;
}

export const EditionContext = createContext<ChessEdition | undefined>(undefined);

export function useChessEdition() {
  const edition = useContext(EditionContext);
  return {
    edition,
    Commentary: edition?.Commentary,
    gamePath: (code: string) => chessGamePath(code, edition?.path),
    lobbyPath: edition ? `${edition.path}?mode=online` : CHESS_LOBBY_PATH,
  };
}
