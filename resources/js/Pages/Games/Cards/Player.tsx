import React from 'react';
import { Link } from '@inertiajs/react';
import { Gamepad2, Trophy } from 'lucide-react';

import MainLayout from '@/Layouts/MainLayout';
import { EmptyState, KpiGrid, PageHeader, PageShell } from '@/Components/layout';
import { cardLeaderboardPath, cardLobbyPath, cardTablePath } from '@/Domain/cards/api';
import type { CardGameSlug, CardPlayer, CardTableSummary } from '@/Domain/cards/types';
import { Rating, actionClass } from '../_components/arbaa/parts';
import { HistoryRow } from '../_components/cards/parts';
import { GAME_TITLE } from '../_lib/cardOnline';

/** A player's page in one card game: the record and the last finished tables. */
export default function Player({ game, player, recent }: { game: CardGameSlug; player: CardPlayer; recent: CardTableSummary[] }) {
  const title = GAME_TITLE[game];
  const key = player.handle.toLocaleLowerCase();
  return (
    <MainLayout>
      <div className="min-h-screen bg-background text-foreground">
        <PageHeader
          width="narrow"
          title={<span dir="auto">{player.handle}</span>}
          subtitle={`لاعب ${title} أونلاين`}
          breadcrumbs={[
            { label: 'الألعاب', href: '/games' },
            { label: title, href: `/games/${game}` },
            { label: 'المتصدرون', href: cardLeaderboardPath(game) },
            { label: player.handle },
          ]}
          actions={
            <Link href={cardLobbyPath(game)} className={actionClass('primary')}>
              <Gamepad2 className="h-4 w-4" aria-hidden />
              العب أونلاين
            </Link>
          }
        />
        <PageShell width="narrow" className="pb-12">
          <KpiGrid
            items={[
              { label: 'التصنيف (Elo)', value: <Rating value={player.rating} /> },
              { label: 'المرتبة', value: player.rank === null ? '-' : <Rating value={player.rank} /> },
              {
                label: 'فوز / خسارة / تعادل',
                value: (
                  <span dir="ltr" className="tabular-nums">
                    {player.wins}/{player.losses}/{player.draws}
                  </span>
                ),
              },
              { label: 'الطاولات المصنّفة', value: <Rating value={player.games} /> },
            ]}
          />

          <section aria-labelledby="cards-recent" className="rounded-2xl border border-border bg-card">
            <h2 id="cards-recent" className="border-b border-border px-4 py-3 text-sm font-extrabold">
              آخر الطاولات
            </h2>
            {recent.length === 0 ? (
              <EmptyState className="m-4" icon={<Trophy className="h-8 w-8" aria-hidden />} title="لا طاولات منتهية بعد" />
            ) : (
              <ul className="divide-y divide-border">
                {recent.map((table) => {
                  const seat = table.seats.findIndex((s) => s.player?.handle.toLocaleLowerCase() === key);
                  if (seat < 0) return null;
                  return (
                    <HistoryRow
                      key={table.code}
                      table={table}
                      seat={seat}
                      action={
                        <Link href={cardTablePath(game, table.code)} className={actionClass('quiet', 'min-h-11 px-3 text-xs')}>
                          عرض
                        </Link>
                      }
                    />
                  );
                })}
              </ul>
            )}
          </section>
        </PageShell>
      </div>
    </MainLayout>
  );
}
