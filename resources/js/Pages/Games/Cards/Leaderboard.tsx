import React from 'react';
import { Link } from '@inertiajs/react';
import { Gamepad2, Trophy } from 'lucide-react';

import MainLayout from '@/Layouts/MainLayout';
import { EmptyState, PageHeader, PageShell } from '@/Components/layout';
import { ResponsiveTable } from '@/Components/directory/ResponsiveTable';
import { TableCell, TableHead, TableRow } from '@/Components/ui/table';
import { cardLobbyPath } from '@/Domain/cards/api';
import type { CardGameSlug, CardPlayer } from '@/Domain/cards/types';
import { Rating, actionClass } from '../_components/arbaa/parts';
import { CardHandleLink } from '../_components/cards/parts';
import { GAME_TITLE } from '../_lib/cardOnline';

const num = (value: number) => (
  <span dir="ltr" className="tabular-nums">
    {value}
  </span>
);

const GAME_WITH_ARTICLE: Record<CardGameSlug, string> = { tarneeb: 'الطرنيب', trix: 'التركس', ludo: 'لودو', barsis: 'البرسيس' };

/** /games/{tarneeb,trix,ludo,barsis}/leaderboard. */
export default function Leaderboard({ game, players }: { game: CardGameSlug; players: CardPlayer[] }) {
  const title = GAME_TITLE[game];
  return (
    <MainLayout>
      <div className="min-h-screen bg-background text-foreground">
        <PageHeader
          width="narrow"
          title="المتصدرون"
          subtitle={`ترتيب لاعبي ${GAME_WITH_ARTICLE[game]} أونلاين حسب التصنيف. يبدأ كل لاعب من 1200، ويُحتسب في الترتيب بعد أول طاولة مصنّفة.`}
          breadcrumbs={[
            { label: 'الألعاب', href: '/games' },
            { label: title, href: `/games/${game}` },
            { label: 'المتصدرون' },
          ]}
          actions={
            <Link href={cardLobbyPath(game)} className={actionClass('primary')}>
              <Gamepad2 className="h-4 w-4" aria-hidden />
              العب أونلاين
            </Link>
          }
        />
        <PageShell width="narrow" className="pb-12">
          {players.length === 0 ? (
            <EmptyState
              icon={<Trophy className="h-8 w-8" aria-hidden />}
              title="لا لاعبين مصنّفين بعد"
              description="أول من يُنهي طاولة مصنّفة يتصدّر القائمة."
              action={
                <Link href={cardLobbyPath(game)} className={actionClass('primary')}>
                  افتح طاولة
                </Link>
              }
            />
          ) : (
            <ResponsiveTable
              items={players}
              getKey={(player) => player.handle}
              mobileLabel="ترتيب اللاعبين"
              regionLabel="جدول المتصدرين"
              desktopHeader={
                <TableRow>
                  <TableHead scope="col" className="w-16">
                    المرتبة
                  </TableHead>
                  <TableHead scope="col">اللاعب</TableHead>
                  <TableHead scope="col">التصنيف (Elo)</TableHead>
                  <TableHead scope="col">فوز</TableHead>
                  <TableHead scope="col">خسارة</TableHead>
                  <TableHead scope="col">تعادل</TableHead>
                  <TableHead scope="col">الطاولات</TableHead>
                </TableRow>
              }
              renderDesktopRow={(player) => (
                <TableRow key={player.handle}>
                  <TableCell className="font-bold">{player.rank === null ? '-' : num(player.rank)}</TableCell>
                  <TableCell>
                    <CardHandleLink game={game} player={player} />
                  </TableCell>
                  <TableCell className="font-bold">
                    <Rating value={player.rating} />
                  </TableCell>
                  <TableCell>{num(player.wins)}</TableCell>
                  <TableCell>{num(player.losses)}</TableCell>
                  <TableCell>{num(player.draws)}</TableCell>
                  <TableCell>{num(player.games)}</TableCell>
                </TableRow>
              )}
              renderMobileItem={(player) => (
                <>
                  <div className="flex items-center gap-3">
                    <span className="w-8 shrink-0 text-center text-sm font-extrabold">{player.rank === null ? '-' : num(player.rank)}</span>
                    <CardHandleLink game={game} player={player} className="min-w-0 flex-1 truncate" />
                    <span className="text-sm font-bold text-primary" dir="ltr">
                      Elo <Rating value={player.rating} />
                    </span>
                  </div>
                  <p className="ps-11 text-xs text-muted-foreground">
                    فوز {num(player.wins)} · خسارة {num(player.losses)} · تعادل {num(player.draws)} · طاولات {num(player.games)}
                  </p>
                </>
              )}
            />
          )}
        </PageShell>
      </div>
    </MainLayout>
  );
}
