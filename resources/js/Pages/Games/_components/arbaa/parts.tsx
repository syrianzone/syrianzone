import React from 'react';
import { Link } from '@inertiajs/react';
import { arbaaGamePath, arbaaPlayerPath } from '@/Domain/arbaa/api';
import type { ArbaaGame, ArbaaPlayerRef } from '@/Domain/arbaa/types';
import { cn } from '@/Lib/utils';
import { PACE_SHORT, nameOf } from '../../_lib/arbaaOnline';
import { Disc } from './ArbaaBoard';
import type { Player } from '../../_lib/arbaa';

/**
 * The shape of an action in the online panels: a 44px touch target, primary
 * (filled) or quiet (outlined). Shared by buttons and links so both read alike.
 */
export function actionClass(tone: 'primary' | 'quiet' = 'quiet', className?: string): string {
  return cn(
    'inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50',
    tone === 'primary'
      ? 'bg-primary text-primary-foreground hover:bg-primary/90'
      : 'border border-input bg-background text-foreground hover:bg-accent hover:text-accent-foreground',
    className,
  );
}

/** A player's handle as a link to their public page, isolated for mixed-script names. */
export function HandleLink({ player, className }: { player: ArbaaPlayerRef; className?: string }) {
  return (
    <Link
      href={arbaaPlayerPath(player.handle)}
      dir="auto"
      className={cn('font-bold underline-offset-4 hover:underline focus-visible:underline', className)}
    >
      {player.handle}
    </Link>
  );
}

/** A rating, in Western digits. */
export function Rating({ value, className }: { value: number; className?: string }) {
  return (
    <span dir="ltr" className={cn('tabular-nums', className)}>
      {value}
    </span>
  );
}

/** A signed rating change: `+16` in the success tone, `-16` in the destructive tone. */
export function Delta({ value }: { value: number }) {
  return (
    <span
      dir="ltr"
      className={cn(
        'font-bold tabular-nums',
        value > 0 ? 'text-success' : value < 0 ? 'text-destructive' : 'text-muted-foreground',
      )}
    >
      {value > 0 ? `+${value}` : value}
    </span>
  );
}

/** One side of a game in a list row: disc, handle and rating, or an empty seat. */
function Side({ game, side }: { game: ArbaaGame; side: Player }) {
  const ref = side === 1 ? game.players.one : game.players.two;
  return (
    <span className="flex min-w-0 items-center gap-1.5">
      <span className="h-4 w-4 shrink-0">
        <Disc player={side} />
      </span>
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
 * (a link or a button) at the end. The whole row is not clickable, so the
 * action is the only control.
 */
export function GameRow({ game, note, action }: { game: ArbaaGame; note?: React.ReactNode; action: React.ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
      <div className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
        <Side game={game} side={1} />
        <Side game={game} side={2} />
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1 text-xs text-muted-foreground">
        <span className="rounded-md bg-muted px-1.5 py-0.5 font-bold">{PACE_SHORT[game.pace]}</span>
        {note}
      </div>
      <div className="shrink-0">{action}</div>
    </li>
  );
}

/** The link to a game, styled as the row's action. */
export function GameLink({ game, children }: { game: ArbaaGame; children: React.ReactNode }) {
  return (
    <Link
      href={arbaaGamePath(game.code)}
      aria-label={`${typeof children === 'string' ? children : 'فتح المباراة'}: ${nameOf(game, 1)} ضد ${nameOf(game, 2)}`}
      className={actionClass()}
    >
      {children}
    </Link>
  );
}
