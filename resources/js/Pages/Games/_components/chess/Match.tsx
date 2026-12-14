import React, { useCallback, useEffect, useState } from 'react';
import type { Move } from 'chess.js';
import { INITIAL_FEN, other, type Colour } from '../../_lib/chess';
import ChessBoard from './ChessBoard';
import MoveList from './MoveList';

type Props = Omit<React.ComponentProps<typeof ChessBoard>, 'lastMove'> & {
  history: readonly Move[];
  player: (side: Colour, history: readonly Move[]) => React.ReactNode;
  modes?: React.ReactNode;
  actions: React.ReactNode;
  children: React.ReactNode;
};

/** Review uses recorded positions only. The actual match, clocks and pending
 * requests keep running. A new move always takes the player back to live play. */
export default function Match({ history, player, modes, actions, children, ...board }: Props) {
  const [review, setReview] = useState<number | null>(null);
  useEffect(() => setReview(null), [board.fen]);
  const goTo = useCallback((target: number) => {
    setReview(target === history.length ? null : target);
  }, [history.length]);
  const ply = Math.min(review ?? history.length, history.length);
  const reviewing = ply < history.length;
  const last = history[ply - 1];
  const visible = reviewing ? history.slice(0, ply) : history;

  return (
    <div className="chess-match">
      {modes}
      <div className="chess-table flex min-w-0 flex-col gap-2">
        {player(other(board.orientation), visible)}
        <ChessBoard {...board}
          fen={reviewing ? last?.after ?? INITIAL_FEN : board.fen}
          movable={reviewing ? null : board.movable}
          label={reviewing ? `مراجعة المباراة، النقلة ${ply}` : board.label}
          animateLastMove={!reviewing && board.animateLastMove}
          lastMove={last ?? null}
        />
        {player(board.orientation, visible)}
      </div>
      <div className="chess-panel flex min-w-0 flex-col bg-card">
        {children}
        <MoveList history={history} ply={ply} goTo={goTo} />
        <div className="chess-actions flex flex-wrap items-center gap-2 p-3">{actions}</div>
      </div>
    </div>
  );
}
