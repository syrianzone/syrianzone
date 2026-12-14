import React from 'react';
import { Link } from '@inertiajs/react';
import { Gamepad2, Trophy } from 'lucide-react';

import MainLayout from '@/Layouts/MainLayout';
import { EmptyState, PageHeader, PageShell } from '@/Components/layout';
import { ResponsiveTable } from '@/Components/directory/ResponsiveTable';
import { TableCell, TableHead, TableRow } from '@/Components/ui/table';
import { CHESS_LOBBY_PATH } from '@/Domain/chess/api';
import type { ChessPlayer } from '@/Domain/chess/types';
import { HandleLink, Rating, actionClass } from '../_components/chess/parts';

import './styles.css';

const num = (value: number) => (
  <span dir="ltr" className="tabular-nums">
    {value}
  </span>
);

export default function Leaderboard({ players }: { players: ChessPlayer[] }) {
  return (
    <MainLayout>
      <div className="chess-room min-h-screen bg-background text-foreground">
        <PageHeader
          width="narrow"
          title="المتصدرون"
          subtitle="ترتيب لاعبي الشطرنج أونلاين حسب التصنيف. يبدأ كل لاعب من 1200، ويُحتسب في الترتيب بعد أول مباراة مصنّفة."
          breadcrumbs={[
            { label: 'الألعاب', href: '/games' },
            { label: 'شطرنج', href: '/games/chess' },
            { label: 'المتصدرون' },
          ]}
          actions={
            <Link href={CHESS_LOBBY_PATH} className={actionClass('primary')}>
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
              description="أول من يُنهي مباراة مصنّفة يتصدّر القائمة."
              action={
                <Link href={CHESS_LOBBY_PATH} className={actionClass('primary')}>
                  ابدأ مباراة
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
                  <TableHead scope="col">المباريات</TableHead>
                </TableRow>
              }
              renderDesktopRow={(player) => (
                <TableRow key={player.handle}>
                  <TableCell className="font-bold">{player.rank === null ? '–' : num(player.rank)}</TableCell>
                  <TableCell>
                    <HandleLink player={player} />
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
                    <span className="w-8 shrink-0 text-center text-sm font-extrabold">
                      {player.rank === null ? '–' : num(player.rank)}
                    </span>
                    <HandleLink player={player} className="min-w-0 flex-1 truncate" />
                    <span className="text-sm font-bold text-primary" dir="ltr">
                      Elo <Rating value={player.rating} />
                    </span>
                  </div>
                  <p className="ps-11 text-xs text-muted-foreground">
                    فوز {num(player.wins)} · خسارة {num(player.losses)} · تعادل {num(player.draws)} · مباريات{' '}
                    {num(player.games)}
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
