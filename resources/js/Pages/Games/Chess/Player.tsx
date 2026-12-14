import React from 'react';
import { Link } from '@inertiajs/react';
import { Gamepad2, Trophy } from 'lucide-react';

import MainLayout from '@/Layouts/MainLayout';
import { EmptyState, KpiGrid, PageHeader, PageShell } from '@/Components/layout';
import { CHESS_LEADERBOARD_PATH, CHESS_LOBBY_PATH, chessGamePath } from '@/Domain/chess/api';
import type { ChessGame, ChessPlayer } from '@/Domain/chess/types';
import { formatGregorianSyrianShort } from '@/Lib/syrian-date';
import { cn } from '@/Lib/utils';
import { Delta, HandleLink, Rating, SideMark, actionClass } from '../_components/chess/parts';
import { COLOUR_NAME, other } from '../_lib/chess';
import { PACE_SHORT, RESULT_LABEL, playerRef, ratingChangeFor, resultFor, sideOf } from '../_lib/chessOnline';
import './styles.css';

const RESULT_TONE = {
  win: 'bg-success/10 text-success',
  loss: 'bg-destructive/10 text-destructive',
  draw: 'bg-muted text-foreground',
  void: 'bg-muted text-muted-foreground',
} as const;

function RecentGame({ game, handle }: { game: ChessGame; handle: string }) {
  const side = sideOf(game, handle);
  if (!side) return null;
  const opponent = playerRef(game, other(side));
  const result = resultFor(game, side);
  const change = ratingChangeFor(game, side);
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-3 text-sm">
      <span className={cn('shrink-0 rounded-md px-2 py-0.5 text-xs font-bold', RESULT_TONE[result])}>
        {RESULT_LABEL[result]}
      </span>
      <SideMark side={side} className="h-5 w-5" />
      <span className="min-w-0 flex-1">
        <span className="sr-only">بـ{COLOUR_NAME[side]} </span>
        ضد {opponent ? <><HandleLink player={opponent} /> <span dir="ltr" className="text-xs text-muted-foreground">Elo {opponent.rating}</span></> : <span className="text-muted-foreground">لا أحد</span>}
        <span className="block text-xs text-muted-foreground">
          <span dir="auto">{PACE_SHORT[game.pace]}</span> · {formatGregorianSyrianShort(game.updated_at)}
        </span>
      </span>
      {change !== null && <Delta value={change} />}
      <Link
        href={chessGamePath(game.code)}
        className={actionClass('quiet', 'min-h-11 px-3 text-xs')}
        aria-label={`عرض المباراة ضد ${opponent?.handle ?? 'لا أحد'}`}
      >
        عرض
      </Link>
    </li>
  );
}

export default function Player({ player, recent }: { player: ChessPlayer; recent: ChessGame[] }) {
  return (
    <MainLayout>
      <div className="chess-room min-h-screen bg-background text-foreground">
        <PageHeader
          width="narrow"
          title={<span dir="auto">{player.handle}</span>}
          subtitle="لاعب شطرنج أونلاين"
          breadcrumbs={[
            { label: 'الألعاب', href: '/games' },
            { label: 'شطرنج', href: '/games/chess' },
            { label: 'المتصدرون', href: CHESS_LEADERBOARD_PATH },
            { label: player.handle },
          ]}
          actions={
            <Link href={CHESS_LOBBY_PATH} className={actionClass('primary')}>
              <Gamepad2 className="h-4 w-4" aria-hidden />
              العب أونلاين
            </Link>
          }
        />
        <PageShell width="narrow" className="pb-12">
          <KpiGrid
            items={[
              { label: 'التصنيف (Elo)', value: <Rating value={player.rating} /> },
              { label: 'المرتبة', value: player.rank === null ? '–' : <Rating value={player.rank} /> },
              {
                label: 'فوز / خسارة / تعادل',
                value: (
                  <span dir="ltr" className="tabular-nums">
                    {player.wins}/{player.losses}/{player.draws}
                  </span>
                ),
              },
              { label: 'المباريات المصنّفة', value: <Rating value={player.games} /> },
            ]}
          />

          <section aria-labelledby="chess-recent" className="rounded-2xl border border-border bg-card">
            <h2 id="chess-recent" className="border-b border-border px-4 py-3 text-sm font-extrabold">
              آخر المباريات
            </h2>
            {recent.length === 0 ? (
              <EmptyState className="m-4" icon={<Trophy className="h-8 w-8" aria-hidden />} title="لا مباريات منتهية بعد" />
            ) : (
              <ul className="divide-y divide-border">
                {recent.map((game) => (
                  <RecentGame key={game.code} game={game} handle={player.handle} />
                ))}
              </ul>
            )}
          </section>
        </PageShell>
      </div>
    </MainLayout>
  );
}
