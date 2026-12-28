import React, { useCallback, useEffect, useId, useState } from 'react';
import { Link, router, usePage } from '@inertiajs/react';
import { CalendarDays, LogIn, RefreshCw, Timer, Trophy } from 'lucide-react';
import { ARBAA_LEADERBOARD_PATH, ARBAA_LOBBY_PATH, arbaaApi, arbaaGamePath } from '@/Domain/arbaa/api';
import type { ArbaaGame, ArbaaMe, ArbaaPace, ArbaaPlayer } from '@/Domain/arbaa/types';
import { apiErrorMessage, apiFieldErrors } from '@/Lib/api';
import { googleLoginHref } from '@/Lib/authRedirect';
import { notify } from '@/Lib/notify';
import { cn } from '@/Lib/utils';
import { HANDLE_HINT, HANDLE_MAX, handleError, sideOf } from '../../_lib/arbaaOnline';
import { GameLink, GameRow, HandleLink, Rating, actionClass } from './parts';

/** How often the open-games list refreshes while the lobby is on screen. */
const LOBBY_REFRESH_MS = 15_000;

/** A titled card in the online lobbies (also used by «شطرنج»). */
export function Panel({ title, children, action }: { title: string; children: React.ReactNode; action?: React.ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="rounded-2xl border border-border bg-card">
      <div className="flex min-h-11 items-center justify-between gap-2 border-b border-border px-4 py-2">
        <h2 id={id} className="text-sm font-extrabold">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function LeaderboardLink() {
  return (
    <Link href={ARBAA_LEADERBOARD_PATH} className={actionClass('quiet')}>
      <Trophy className="h-4 w-4" aria-hidden />
      المتصدرون
    </Link>
  );
}

/** Open games anyone can see; signed-in players with a handle can join them. */
function OpenGames({ myHandle, canJoin }: { myHandle: string | null; canJoin: boolean }) {
  const [games, setGames] = useState<ArbaaGame[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [joining, setJoining] = useState<string | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const list = await arbaaApi.openGames({ signal });
      setGames(list);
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

  const join = async (game: ArbaaGame) => {
    setJoining(game.code);
    try {
      const joined = await arbaaApi.join(game.code);
      router.visit(arbaaGamePath(joined.code));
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
                      aria-label={`انضم إلى مباراة ${game.players.one?.handle ?? ''}`}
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
      <div className="rounded-2xl border border-border bg-card p-4 text-sm leading-relaxed">
        <p className="font-bold">العب «الأربعة تربح» أونلاين ضد لاعبين آخرين.</p>
        <p className="mt-1 text-muted-foreground">
          مباريات سريعة بدقيقتين للحركة، أو يومية بيوم كامل للحركة. لكل لاعب اسم مستعار وتصنيف يرتفع مع الفوز،
          ولا يظهر اسمك الحقيقي أو بريدك لأحد.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <a href={googleLoginHref(ARBAA_LOBBY_PATH)} className={actionClass('primary')}>
            <LogIn className="h-4 w-4" aria-hidden />
            سجّل الدخول للعب أونلاين
          </a>
          <LeaderboardLink />
        </div>
      </div>
      <OpenGames myHandle={null} canJoin={false} />
    </>
  );
}

/** The handle picker. The handle is the account's one games handle, so «شطرنج» uses this form too. */
export function HandleForm({ onSaved }: { onSaved: (player: ArbaaPlayer) => void }) {
  const [handle, setHandle] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const inputId = useId();
  const hintId = useId();
  const errorId = useId();

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    const local = handleError(handle);
    if (local) {
      setError(local);
      return;
    }
    setSaving(true);
    try {
      const player = await arbaaApi.setHandle(handle.trim());
      notify.success(`أهلاً ${player.handle}! اسمك المستعار جاهز.`);
      onSaved(player);
    } catch (err) {
      const fields = apiFieldErrors(err, { arabicOnly: true });
      const message = fields.handle ?? apiErrorMessage(err, 'تعذّر حفظ الاسم المستعار.');
      setError(message);
      if (!fields.handle) notify.error(message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="rounded-2xl border border-border bg-card p-4" noValidate>
      <h2 className="text-sm font-extrabold">اختر اسمك المستعار</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        يظهر هذا الاسم لخصومك وفي قائمة المتصدرين بدل اسمك الحقيقي، ولا يمكن تكراره.
      </p>
      <label htmlFor={inputId} className="mt-3 block text-sm font-bold">
        الاسم المستعار
      </label>
      <div className="mt-1.5 flex flex-wrap gap-2">
        <input
          id={inputId}
          value={handle}
          onChange={(event) => {
            setHandle(event.target.value);
            if (error) setError(null);
          }}
          maxLength={HANDLE_MAX + 5}
          autoComplete="nickname"
          spellCheck={false}
          dir="auto"
          aria-invalid={error ? true : undefined}
          aria-describedby={cn(hintId, error && errorId)}
          className="min-h-11 min-w-0 flex-1 rounded-xl border border-input bg-background px-3 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        <button type="submit" disabled={saving} className={actionClass('primary')}>
          {saving ? 'جارٍ الحفظ…' : 'حفظ'}
        </button>
      </div>
      <p id={hintId} className="mt-1.5 text-xs text-muted-foreground">
        {HANDLE_HINT}
      </p>
      {error && (
        <p id={errorId} role="alert" className="mt-1 text-xs font-bold text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}

function Record({ player }: { player: ArbaaPlayer }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-border bg-card px-4 py-3 text-sm">
      <p className="flex-1 whitespace-nowrap">
        تلعب باسم <HandleLink player={player} />
      </p>
      <dl className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <div className="flex gap-1">
          <dt>التصنيف</dt>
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

const PACES: { pace: ArbaaPace; label: string; hint: string; icon: typeof Timer }[] = [
  { pace: 'live', label: 'مباراة سريعة', hint: 'دقيقتان للحركة', icon: Timer },
  { pace: 'daily', label: 'مباراة يومية', hint: 'يوم للحركة', icon: CalendarDays },
];

function CreateButtons() {
  const [creating, setCreating] = useState<ArbaaPace | null>(null);

  const create = async (pace: ArbaaPace) => {
    setCreating(pace);
    try {
      const game = await arbaaApi.create(pace);
      router.visit(arbaaGamePath(game.code));
    } catch (err) {
      notify.error(apiErrorMessage(err, 'تعذّر إنشاء المباراة.'));
      setCreating(null);
    }
  };

  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {PACES.map(({ pace, label, hint, icon: Icon }) => (
        <button
          key={pace}
          type="button"
          onClick={() => void create(pace)}
          disabled={creating !== null}
          className={actionClass(pace === 'live' ? 'primary' : 'quiet', 'min-h-14 flex-col gap-0.5 py-2')}
        >
          <span className="flex items-center gap-1.5">
            <Icon className="h-4 w-4" aria-hidden />
            {creating === pace ? 'جارٍ الإنشاء…' : label}
          </span>
          <span className="text-xs font-medium opacity-90">{hint}</span>
        </button>
      ))}
    </div>
  );
}

function MyGames({ games, handle }: { games: ArbaaGame[]; handle: string }) {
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
  const [me, setMe] = useState<ArbaaMe | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    setError(null);
    try {
      setMe(await arbaaApi.me({ signal }));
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
        <HandleForm onSaved={(player) => setMe({ ...me, player })} />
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
      <CreateButtons />
      <MyGames games={me.games} handle={me.player.handle} />
      <OpenGames myHandle={me.player.handle} canJoin />
      <div className="flex flex-wrap justify-center gap-2">
        <LeaderboardLink />
      </div>
    </>
  );
}

/** The online mode on /games/arbaa: sign-in, handle, new games, open games, my games. */
export default function OnlineLobby() {
  const user = usePage<{ auth?: { user: { id: number } | null } }>().props.auth?.user ?? null;
  return <div className="flex flex-col gap-4">{user ? <PlayerLobby /> : <GuestPanel />}</div>;
}
