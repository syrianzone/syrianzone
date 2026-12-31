import React, { useCallback, useEffect, useState } from 'react';
import { Link, usePage } from '@inertiajs/react';
import { LogIn, Trophy } from 'lucide-react';
import { CHESS_LEADERBOARD_PATH, CHESS_LOBBY_PATH, chessApi } from '@/Domain/chess/api';
import type { ChessGame, ChessMe, ChessPlayer } from '@/Domain/chess/types';
import { apiErrorMessage } from '@/Lib/api';
import { googleLoginHref } from '@/Lib/authRedirect';
import Matchmaking, { PACES } from './Matchmaking';
import { sideOf } from '../../_lib/chessOnline';
import { HandleForm, Panel } from '../arbaa/OnlineLobby';
import { GameLink, GameRow, HandleLink, Rating, actionClass } from './parts';

function LeaderboardLink() {
  return (
    <Link href={CHESS_LEADERBOARD_PATH} className={actionClass('quiet')}>
      <Trophy className="h-4 w-4" aria-hidden />
      المتصدرون
    </Link>
  );
}

function GuestPanel() {
  return (
    <div className="rounded-xl bg-card p-5 text-sm leading-relaxed">
      <h2 className="text-xl font-extrabold">العب الشطرنج أونلاين</h2>
      <p className="mt-1 text-muted-foreground">
        العب باسم مستعار وابدأ بتصنيف <span dir="ltr">Elo 1200</span>. لا يظهر اسمك الحقيقي أو بريدك للاعبين.
      </p>
      <p className="mt-2 text-muted-foreground">نبحث عن خصم تلقائياً عند اختيار الوقت، لمدة 60 ثانية كحدّ أقصى.</p>
      <ul className="my-5 grid grid-cols-2 gap-2">
        {PACES.map(({ pace, label, hint, icon: Icon }) => (
          <li key={pace} className="flex flex-col items-center gap-1 rounded-lg bg-background p-2 text-center">
            <Icon className="my-1 size-6 text-primary" aria-hidden />
            <span className="font-bold">{label}</span>
            <span className="text-xs text-muted-foreground">{hint}</span>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <a href={googleLoginHref(CHESS_LOBBY_PATH)} className={actionClass('primary', 'flex-1')}>
          <LogIn className="size-5" aria-hidden />
          سجّل الدخول للعب أونلاين
        </a>
        <LeaderboardLink />
      </div>
    </div>
  );
}

function Record({ player }: { player: ChessPlayer }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-border bg-card px-4 py-3 text-sm">
      <p className="flex-1 whitespace-nowrap">
        تلعب باسم <HandleLink player={player} />
      </p>
      <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <div className="flex gap-1">
          <dt>التصنيف (Elo)</dt>
          <dd className="font-bold text-foreground">
            <Rating value={player.rating} />
          </dd>
        </div>
        {player.rank !== null && (
          <div className="flex gap-1">
            <dt>المرتبة</dt>
            <dd className="font-bold text-foreground">
              <Rating value={player.rank} />
            </dd>
          </div>
        )}
        <div className="flex gap-1">
          <dt>فوز/خسارة/تعادل</dt>
          <dd dir="ltr" className="font-bold tabular-nums text-foreground">
            {player.wins}/{player.losses}/{player.draws}
          </dd>
        </div>
      </dl>
    </div>
  );
}

function MyGames({ games, handle }: { games: ChessGame[]; handle: string }) {
  return (
    <Panel title="مبارياتي">
      {games.length === 0 ? (
        <p className="px-4 py-4 text-sm text-muted-foreground">لا مباريات جارية لك الآن.</p>
      ) : (
        <ul className="divide-y divide-border">
          {games.map((game) => {
            const side = sideOf(game, handle);
            const myTurn = game.status === 'active' && side === game.turn;
            return (
              <GameRow
                key={game.code}
                game={game}
                note={
                  game.status === 'waiting' ? (
                    <span>بانتظار خصم</span>
                  ) : myTurn ? (
                    <span className="font-bold text-primary">دورك</span>
                  ) : (
                    <span>دور الخصم</span>
                  )
                }
                action={<GameLink game={game}>{myTurn ? 'العب' : 'افتح'}</GameLink>}
              />
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

function PlayerLobby() {
  const [me, setMe] = useState<ChessMe | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    setError(null);
    try {
      setMe(await chessApi.me({ signal }));
    } catch (err) {
      if (signal?.aborted) return;
      setError(apiErrorMessage(err, 'تعذّر تحميل حسابك في اللعبة.'));
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  if (error) {
    return (
      <div className="rounded-2xl border border-border bg-card p-4">
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
        <button type="button" onClick={() => void load()} className={actionClass('quiet', 'mt-3')}>
          إعادة المحاولة
        </button>
      </div>
    );
  }

  if (!me) {
    return (
      <p role="status" className="rounded-2xl border border-border bg-card p-4 text-sm text-muted-foreground">
        جاري تحميل حسابك…
      </p>
    );
  }

  if (!me.player) {
    return (
      <>
        <HandleForm onSaved={() => void load()} />
        <p className="text-xs text-muted-foreground">الاسم المستعار واحد لكل ألعاب الموقع أونلاين، ومنها «الأربعة تربح».</p>
        <div className="flex flex-wrap gap-2">
          <LeaderboardLink />
        </div>
      </>
    );
  }

  return (
    <>
      <Record player={me.player} />
      <Matchmaking handle={me.player.handle} />
      <MyGames games={me.games} handle={me.player.handle} />
      <div className="flex flex-wrap justify-center gap-2">
        <LeaderboardLink />
      </div>
    </>
  );
}

/** The online mode on /games/chess: sign-in, handle, matchmaking, my games. */
export default function OnlineLobby() {
  const user = usePage<{ auth?: { user: { id: number } | null } }>().props.auth?.user ?? null;
  return <div className="flex flex-col gap-4">{user ? <PlayerLobby /> : <GuestPanel />}</div>;
}
