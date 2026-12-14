import React from 'react';
import { Link } from '@inertiajs/react';
import { Bot } from 'lucide-react';
import { cardPlayerPath } from '@/Domain/cards/api';
import type { CardGameSlug, CardPlayerRef, CardTableSummary } from '@/Domain/cards/types';
import { cn } from '@/Lib/utils';
import { RESULT_LABEL, totalsText, unitOf, unitsOf } from '../../_lib/cardOnline';
import { Delta, Rating } from '../arbaa/parts';

/** A player's handle as a link to their page in this game, isolated for mixed-script names. */
export function CardHandleLink({ game, player, className }: { game: CardGameSlug; player: CardPlayerRef; className?: string }) {
  return (
    <Link
      href={cardPlayerPath(game, player.handle)}
      dir="auto"
      className={cn('font-bold underline-offset-4 hover:underline focus-visible:underline', className)}
    >
      {player.handle}
    </Link>
  );
}

/** One seat in a list row: the handle and rating, the computer, or an empty seat. */
function SeatChip({ table, seat }: { table: CardTableSummary; seat: number }) {
  const entry = table.seats[seat];
  return (
    <span className="flex min-w-0 items-center gap-1">
      {entry.player ? (
        <span className="min-w-0 truncate">
          <span dir="auto" className="font-bold">
            {entry.player.handle}
          </span>{' '}
          <span className="text-xs text-muted-foreground">
            (<Rating value={entry.player.rating} />)
          </span>
        </span>
      ) : entry.bot ? (
        <span className="flex items-center gap-1 text-muted-foreground">
          <Bot className="h-3.5 w-3.5" aria-hidden />
          الحاسوب
        </span>
      ) : (
        <span className="text-muted-foreground">مقعد فارغ</span>
      )}
    </span>
  );
}

/**
 * A table in a list: its seats grouped by team (or one per line in solo
 * Trix), a note, then one action at the end.
 */
export function TableRow({ table, note, action }: { table: CardTableSummary; note?: React.ReactNode; action: React.ReactNode }) {
  const groups = unitsOf(table);
  const open = table.seats.filter((s) => !s.player).length;
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
      <div className="grid min-w-0 flex-1 gap-1 text-sm sm:grid-cols-2">
        {groups.map((group, i) => (
          <div key={i} className="flex min-w-0 flex-wrap items-center gap-x-2">
            {table.teams && <span className="text-xs font-bold text-muted-foreground">{i === 0 ? 'الفريق الأول:' : 'الفريق الثاني:'}</span>}
            {group.map((seat, j) => (
              <React.Fragment key={seat}>
                {j > 0 && <span className="text-muted-foreground">و</span>}
                <SeatChip table={table} seat={seat} />
              </React.Fragment>
            ))}
          </div>
        ))}
      </div>
      <div className="flex shrink-0 flex-col items-end gap-1 text-xs text-muted-foreground">
        {(table.game === 'ludo' || table.game === 'barsis') && (
          <span className="rounded-md bg-muted px-1.5 py-0.5 font-bold">{table.seats.length === 2 ? 'مقعدان' : `${table.seats.length} مقاعد`}</span>
        )}
        {table.game === 'trix' && (
          <span className="rounded-md bg-muted px-1.5 py-0.5 font-bold">{table.teams ? 'فريقين' : 'يهودية'}</span>
        )}
        {note ?? (table.status === 'waiting' ? <span>{open === 0 ? 'مكتملة' : `${open} مقاعد فارغة`}</span> : table.status === 'active' ? <span>جارية</span> : null)}
      </div>
      <div className="shrink-0">{action}</div>
    </li>
  );
}

/** A finished table in a player's history: the result for `seat`, the points and the rating change. */
export function HistoryRow({ table, seat, action }: { table: CardTableSummary; seat: number; action: React.ReactNode }) {
  const result = table.result;
  const outcome =
    table.end_reason !== 'complete' || !result
      ? 'void'
      : result.winner === null
        ? 'draw'
        : result.winner === unitOf(table, seat)
          ? 'win'
          : 'loss';
  const change = table.rating_changes?.[seat] ?? null;
  return (
    <TableRow
      table={table}
      note={
        <span className="flex items-center gap-1.5">
          <span className="font-bold text-foreground">{RESULT_LABEL[outcome]}</span>
          {change !== null && table.rated && <Delta value={change} />}
          <span className="sr-only">{totalsText(table)}</span>
        </span>
      }
      action={action}
    />
  );
}
