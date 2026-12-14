import React, { useCallback, useEffect, useState } from 'react';
import { Link, router, usePage } from '@inertiajs/react';
import { CalendarDays, LogIn, RefreshCw, Timer, Trophy, Zap } from 'lucide-react';
import { CHESS_LEADERBOARD_PATH, CHESS_LOBBY_PATH, chessApi, chessGamePath } from '@/Domain/chess/api';
import type { ChessColourChoice, ChessGame, ChessMe, ChessPace, ChessPlayer } from '@/Domain/chess/types';
import { apiErrorMessage } from '@/Lib/api';
import { googleLoginHref } from '@/Lib/authRedirect';
import { notify } from '@/Lib/notify';
import { cn } from '@/Lib/utils';
import { sideOf } from '../../_lib/chessOnline';
import { HandleForm, Panel } from '../arbaa/OnlineLobby';
import { GameLink, GameRow, HandleLink, Rating, SideMark, actionClass } from './parts';

/** How often the open-games list refreshes while the lobby is on screen. */
const LOBBY_REFRESH_MS = 15_000;

function LeaderboardLink() {
  return (
    <Link href={CHESS_LEADERBOARD_PATH} className={actionClass('quiet')}>
      <Trophy className="h-4 w-4" aria-hidden />
      المتصدرون
    </Link>
  );
}

/** Open games anyone can see; signed-in players with a handle can join them. */
function OpenGames({ myHandle, canJoin }: { myHandle: string | null; canJoin: boolean }) {
  const [games, setGames] = useState<ChessGame[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [joining, setJoining] = useState<string | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      setGames(await chessApi.openGames({ signal }));
      setError(null);
    } catch (err) {
      if (signal?.aborted) return;
      setError(apiErrorMessage(err, 'تعذّر تحميل المباريات المفتوحة.'));
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    const timer = window.setInterval(() => {
      if (!document.hidden) void load(controller.signal);
    }, LOBBY_REFRESH_MS);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, [load]);

  const join = async (game: ChessGame) => {
    setJoining(game.code);
    try {
      const joined = await chessApi.join(game.code);
      router.visit(chessGamePath(joined.code));
    } catch (err) {
      notify.error(apiErrorMessage(err, 'تعذّر الانضمام إلى المباراة.'));
      setJoining(null);
      void load();
    }
  };

  return (
    <Panel
      title="مباريات تنتظر خصماً"
      action={
        <button
          type="button"
          onClick={() => void load()}
          aria-label="تحديث قائمة المباريات المفتوحة"
          title="تحديث"
          className="flex h-11 w-11 items-center justify-center rounded-xl text-muted-foreground hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <RefreshCw className="h-4 w-4" aria-hidden />
        </button>
      }
    >
      {error ? (
        <p role="alert" className="px-4 py-4 text-sm text-destructive">
          {error}
        </p>
      ) : games === null ? (
        <p className="px-4 py-4 text-sm text-muted-foreground" role="status">
          جاري التحميل…
        </p>
      ) : games.length === 0 ? (
        <p className="px-4 py-4 text-sm text-muted-foreground">
          لا مباريات مفتوحة الآن. أنشئ واحدة وأرسل رابطها لصديق، أو انتظر من ينضم.
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {games.map((game) => {
            const mine = sideOf(game, myHandle) !== null;
            const host = game.creator === 'w' ? game.players.white : game.players.black;
            return (
              <GameRow
                key={game.code}
                game={game}
                action={
                  mine || !canJoin ? (
                    <GameLink game={game}>{mine ? 'مباراتك' : 'شاهد'}</GameLink>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void join(game)}
                      disabled={joining !== null}
                      aria-label={`انضم إلى مباراة ${host?.handle ?? ''}`}
                      className={actionClass('primary')}
                    >
                      {joining === game.code ? 'جارٍ الانضمام…' : 'انضم'}
                    </button>
                  )
                }
              />
            );
          })}
        </ul>
      )}
    </Panel>
  );
}

function GuestPanel() {
  return (
    <>
      <div className="rounded-xl bg-card p-5 text-sm leading-relaxed">
        <h2 className="text-xl font-extrabold">العب الشطرنج أونلاين</h2>
        <p className="mt-1 text-muted-foreground">
          العب باسم مستعار وابدأ بتصنيف <span dir="ltr">Elo 1200</span>. لا يظهر اسمك الحقيقي أو بريدك للاعبين.
        </p>
        <ul className="my-5 grid grid-cols-3 gap-2">
          {PACES.map(({ pace, label, hint, icon: Icon }) => (
            <li key={pace} className="flex flex-col items-center gap-1 rounded-lg bg-background p-2 text-center">
              <Icon className="my-1 size-6 text-primary" aria-hidden />
              <span className="font-bold">{label}</span>
              <span className="text-xs text-muted-foreground">{hint}</span>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <a href={googleLoginHref(CHESS_LOBBY_PATH)} className={actionClass('primary', 'chess-new flex-1')}>
            <LogIn className="size-5" aria-hidden />
            سجّل الدخول للعب أونلاين
          </a>
          <LeaderboardLink />
        </div>
      </div>
      <OpenGames myHandle={null} canJoin={false} />
    </>
  );
}

function Record({ player }: { player: ChessPlayer }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-border bg-card px-4 py-3 text-sm">
      <p className="min-w-0 flex-1">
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

const PACES: { pace: ChessPace; label: string; hint: string; icon: typeof Timer }[] = [
  { pace: 'blitz', label: 'خاطفة', hint: '5 دقائق + 3 ثوانٍ', icon: Zap },
  { pace: 'rapid', label: 'سريعة', hint: '10 دقائق + 5 ثوانٍ', icon: Timer },
  { pace: 'daily', label: 'يومية', hint: 'يوم لكل نقلة', icon: CalendarDays },
];

const COLOURS: { colour: ChessColourChoice; label: string }[] = [
  { colour: 'white', label: 'الأبيض' },
  { colour: 'random', label: 'عشوائي' },
  { colour: 'black', label: 'الأسود' },
];

function CreateGame() {
  const [creating, setCreating] = useState<ChessPace | null>(null);
  const [colour, setColour] = useState<ChessColourChoice>('random');

  const create = async (pace: ChessPace) => {
    setCreating(pace);
    try {
      const game = await chessApi.create(pace, colour);
      router.visit(chessGamePath(game.code));
    } catch (err) {
      notify.error(apiErrorMessage(err, 'تعذّر إنشاء المباراة.'));
      setCreating(null);
    }
  };

  return (
    <Panel title="مباراة جديدة">
      <div className="flex flex-col gap-3 p-4">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span id="chess-colour-label" className="font-bold">
            تلعب بـ
          </span>
          <div role="group" aria-labelledby="chess-colour-label" className="flex gap-1 rounded-xl border border-border bg-background p-1">
            {COLOURS.map((option) => (
              <button
                key={option.colour}
                type="button"
                aria-pressed={colour === option.colour}
                onClick={() => setColour(option.colour)}
                className={cn(
                  'flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  colour === option.colour
                    ? 'bg-secondary text-secondary-foreground'
                    : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground',
                )}
              >
                {option.colour !== 'random' && <SideMark side={option.colour === 'white' ? 'w' : 'b'} className="h-4 w-4" />}
                {option.label}
              </button>
            ))}
          </div>
        </div>
        <div className="grid gap-2 sm:grid-cols-3">
          {PACES.map(({ pace, label, hint, icon: Icon }) => (
            <button
              key={pace}
              type="button"
              onClick={() => void create(pace)}
              disabled={creating !== null}
              className={actionClass(pace === 'blitz' ? 'primary' : 'quiet', 'min-h-14 flex-col gap-0.5 py-2')}
            >
              <span className="flex items-center gap-1.5">
                <Icon className="h-4 w-4" aria-hidden />
                {creating === pace ? 'جارٍ الإنشاء…' : label}
              </span>
              <span className="text-xs font-medium opacity-90">{hint}</span>
            </button>
          ))}
        </div>
      </div>
    </Panel>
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
        <OpenGames myHandle={null} canJoin={false} />
      </>
    );
  }

  return (
    <>
      <Record player={me.player} />
      <CreateGame />
      <MyGames games={me.games} handle={me.player.handle} />
      <OpenGames myHandle={me.player.handle} canJoin />
      <div className="flex flex-wrap justify-center gap-2">
        <LeaderboardLink />
      </div>
    </>
  );
}

/** The online mode on /games/chess: sign-in, handle, new games, open games, my games. */
export default function OnlineLobby() {
  const user = usePage<{ auth?: { user: { id: number } | null } }>().props.auth?.user ?? null;
  return <div className="flex flex-col gap-4">{user ? <PlayerLobby /> : <GuestPanel />}</div>;
}
