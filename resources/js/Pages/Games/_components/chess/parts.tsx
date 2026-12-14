import { useChessEdition } from './edition';
import React from 'react';
import { Link } from '@inertiajs/react';
import { chessPlayerPath } from '@/Domain/chess/api';
import type { ChessGame, ChessPlayerRef, ChessSide } from '@/Domain/chess/types';
import { cn } from '@/Lib/utils';
import { PACE_SHORT, nameOf, playerRef } from '../../_lib/chessOnline';
import { Rating, actionClass } from '../arbaa/parts';
import ChessPiece from './ChessPiece';

export { Delta, Rating, actionClass } from '../arbaa/parts';

/** A player's handle as a link to their chess page, isolated for mixed-script names. */
export function HandleLink({ player, className }: { player: ChessPlayerRef; className?: string }) {
  return (
    <Link
      href={chessPlayerPath(player.handle)}
      dir="auto"
      className={cn('font-bold underline-offset-4 hover:underline focus-visible:underline', className)}
    >
      {player.handle}
    </Link>
  );
}

/** The colour a side plays, as a small king. */
export function SideMark({ side, className }: { side: ChessSide; className?: string }) {
  return (
    <span className={cn('sz-chess-sq--light block shrink-0 rounded-md p-px', className)}>
      <ChessPiece type="k" colour={side} />
    </span>
  );
}

/** One side of a game in a list row: colour, handle and rating, or an empty seat. */
function Side({ game, side }: { game: ChessGame; side: ChessSide }) {
  const ref = playerRef(game, side);
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <SideMark side={side} className="h-5 w-5" />
      {ref ? (
        <span className="min-w-0 truncate">
          <span dir="auto" className="font-bold">
            {ref.handle}
          </span>{' '}
          <span className="text-xs text-muted-foreground">
            (<Rating value={ref.rating} />)
          </span>
        </span>
      ) : (
        <span className="text-muted-foreground">مقعد فارغ</span>
      )}
    </span>
  );
}

/**
 * A game in a lobby list: both sides, the pace and a note, then one action
 * (a link or a button) at the end.
 */
export function GameRow({ game, note, action }: { game: ChessGame; note?: React.ReactNode; action: React.ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
      <div className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
        <Side game={game} side="w" />
        <Side game={game} side="b" />
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1 text-xs text-muted-foreground">
        <span dir="auto" className="rounded-md bg-muted px-1.5 py-0.5 font-bold">
          {PACE_SHORT[game.pace]}
        </span>
        {note}
      </div>
      <div className="shrink-0">{action}</div>
    </li>
  );
}

/** The link to a game, styled as the row's action. */
export function GameLink({ game, children }: { game: ChessGame; children: React.ReactNode }) {
  const { gamePath } = useChessEdition();
  return (
    <Link
      href={gamePath(game.code)}
      aria-label={`${typeof children === 'string' ? children : 'فتح المباراة'}: ${nameOf(game, 'w')} ضد ${nameOf(game, 'b')}`}
      className={actionClass()}
    >
      {children}
    </Link>
  );
}
