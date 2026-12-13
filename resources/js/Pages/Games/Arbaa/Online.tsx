import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, usePage } from '@inertiajs/react';
import { Eye, Flag, LogIn, Share2, UserPlus, X } from 'lucide-react';

import MainLayout from '@/Layouts/MainLayout';
import { ARBAA_LEADERBOARD_PATH, ARBAA_LOBBY_PATH, arbaaApi, arbaaGamePath } from '@/Domain/arbaa/api';
import type { ArbaaGame, ArbaaStateBroadcast } from '@/Domain/arbaa/types';
import { apiErrorMessage, apiErrorStatus } from '@/Lib/api';
import { googleLoginHref } from '@/Lib/authRedirect';
import { confirmDialog } from '@/Lib/confirm';
import { notify } from '@/Lib/notify';
import { cn } from '@/Lib/utils';
import { shareOrCopy } from '@/Lib/webShare';
import { initEcho } from '@/echo';
import GameShell from '../_components/GameShell';
import HeaderButton from '../_components/HeaderButton';
import HeaderPortal from '../_components/HeaderPortal';
import ArbaaBoard, { Disc } from '../_components/arbaa/ArbaaBoard';
import { Delta, HandleLink, Rating, actionClass } from '../_components/arbaa/parts';
import { ArbaaRules } from '../_components/Arbaa';
import { play, type Player } from '../_lib/arbaa';
import {
  PACE_LABEL,
  describeNewMoves,
  endText,
  formatCountdown,
  gameToState,
  isLive,
  isNewer,
  msLeft,
  nameOf,
  playerRef,
  ratingChangeFor,
  sideOf,
  statusText,
  winningCells,
} from '../_lib/arbaaOnline';
import './styles.css';

/** Poll interval without a live socket (or while the tab is hidden), and with one. */
const POLL_FAST_MS = 2_000;
const POLL_SLOW_MS = 15_000;

interface EchoLike {
  channel: (name: string) => { listen: (event: string, callback: (payload: ArbaaStateBroadcast) => void) => unknown };
  leave: (name: string) => void;
  connector?: { pusher?: { connection?: { state?: string } } };
}

/** True when the shared Echo socket is up, so broadcasts arrive without polling. */
function socketConnected(): boolean {
  if (typeof window === 'undefined') return false;
  const echo = (window as unknown as { Echo?: EchoLike }).Echo;
  return echo?.connector?.pusher?.connection?.state === 'connected';
}

/** A link in the header strip, shaped like `HeaderButton`. */
function HeaderLink({ href, icon: Icon, children }: { href: string; icon: typeof LogIn; children: React.ReactNode }) {
  return (
    <a
      href={href}
      className="flex shrink-0 items-center gap-1.5 rounded-xl border border-input bg-background px-3 py-2 text-xs font-bold text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
    >
      <Icon className="h-4 w-4" aria-hidden />
      {children}
    </a>
  );
}

function PlayerCard({
  game,
  side,
  me,
  countdown,
}: {
  game: ArbaaGame;
  side: Player;
  me: Player | null;
  countdown: string | null;
}) {
  const ref = playerRef(game, side);
  const toMove = game.status === 'active' && game.turn === side;
  const change = ratingChangeFor(game, side);
  return (
    <div
      className={cn(
        'flex min-w-0 items-center gap-2.5 rounded-2xl border bg-card px-3 py-2.5',
        toMove ? 'border-primary ring-1 ring-primary' : 'border-border',
      )}
    >
      <span className="h-8 w-8 shrink-0">
        <Disc player={side} />
      </span>
      <div className="min-w-0 flex-1 text-sm">
        <p className="flex min-w-0 items-center gap-1.5">
          {ref ? <HandleLink player={ref} className="truncate" /> : <span className="text-muted-foreground">بانتظار خصم…</span>}
          {me === side && <span className="shrink-0 rounded-md bg-primary/10 px-1.5 text-xs font-bold text-primary">أنت</span>}
        </p>
        <p className="text-xs text-muted-foreground">
          {side === 1 ? 'يبدأ' : 'الثاني'}
          {ref && (
            <>
              {' · '}التصنيف <Rating value={ref.rating} />
            </>
          )}
          {change !== null && (
            <>
              {' '}
              <Delta value={change} />
            </>
          )}
        </p>
      </div>
      {toMove && countdown !== null && (
        <span
          dir="ltr"
          className="shrink-0 rounded-lg bg-muted px-2 py-1 font-mono text-sm font-bold tabular-nums"
          aria-label={`الوقت المتبقي ${countdown}`}
        >
          {countdown}
        </span>
      )}
    </div>
  );
}

export default function Online({ game: initial }: { game: ArbaaGame }) {
  const user = usePage<{ auth?: { user: { id: number } | null } }>().props.auth?.user ?? null;
  const [game, setGame] = useState<ArbaaGame>(initial);
  const gameRef = useRef<ArbaaGame>(initial);
  /** The viewer's handle; null for a guest, before /me answers, or without one. */
  const [myHandle, setMyHandle] = useState<string | null>(null);
  const [meLoaded, setMeLoaded] = useState(!user);
  const myHandleRef = useRef<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<number | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [syncError, setSyncError] = useState(false);
  /** Null on the server and the first client render, so the countdown never mismatches on hydration. */
  const [now, setNow] = useState<number | null>(null);
  const deadlineRefetched = useRef<string | null>(null);

  const code = game.code;
  const me = sideOf(game, myHandle);

  /** Show `next` when it is newer than what is on screen, and announce what changed. */
  const apply = useCallback((next: ArbaaGame) => {
    const current = gameRef.current;
    if (!isNewer(current, next)) return;
    gameRef.current = next;
    setGame(next);
    if (current.code !== next.code) return;

    const mine = sideOf(next, myHandleRef.current);
    const lines = describeNewMoves(current, next, mine);
    if (current.status === 'waiting' && next.status === 'active') {
      const joined = `انضم ${nameOf(next, 2)}، وبدأت المباراة.`;
      lines.unshift(joined);
      if (mine === 1) notify.info(joined);
    }
    if (isLive(current) && !isLive(next)) lines.push(endText(next, mine));
    if (lines.length) setAnnouncement(lines.join(' '));
  }, []);

  // Inertia reuses this component when it visits another game.
  useEffect(() => {
    apply(initial);
  }, [apply, initial]);

  const refresh = useCallback(async () => {
    try {
      apply(await arbaaApi.game(gameRef.current.code));
      setSyncError(false);
    } catch {
      // Shown inline as a status line; the next poll retries.
      setSyncError(true);
    }
  }, [apply]);

  // Which side, if any, the signed-in viewer plays.
  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    arbaaApi
      .me({ signal: controller.signal })
      .then((data) => {
        myHandleRef.current = data.player?.handle ?? null;
        setMyHandle(myHandleRef.current);
        setMeLoaded(true);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setMeLoaded(true);
        notify.error(apiErrorMessage(err, 'تعذّر التعرّف على حسابك في اللعبة، فتعرض الصفحة المباراة للمشاهدة.'));
      });
    return () => controller.abort();
  }, [user]);

  // Realtime: the public channel pushes every new state.
  useEffect(() => {
    let active = true;
    let echo: EchoLike | null = null;
    const channel = `arbaa.game.${code}`;
    initEcho()
      .then((instance: EchoLike | null) => {
        if (!active || !instance) return;
        echo = instance;
        instance.channel(channel).listen('.arbaa.state', (payload) => {
          if (payload?.game) apply(payload.game);
        });
      })
      .catch(() => {
        // No socket: the poll below keeps the game current.
      });
    return () => {
      active = false;
      echo?.leave(channel);
    };
  }, [apply, code]);

  // Polling fallback: fast without a socket, slow with one; none once the game is over.
  const live = isLive(game);
  useEffect(() => {
    if (!live) return;
    let timer = 0;
    let stopped = false;
    const schedule = () => {
      const delay = socketConnected() || document.hidden ? POLL_SLOW_MS : POLL_FAST_MS;
      timer = window.setTimeout(async () => {
        await refresh();
        if (!stopped && isLive(gameRef.current)) schedule();
      }, delay);
    };
    const onVisible = () => {
      if (document.hidden) return;
      window.clearTimeout(timer);
      void refresh().then(() => {
        if (!stopped && isLive(gameRef.current)) schedule();
      });
    };
    schedule();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [code, live, refresh]);

  // The clock: one tick a second while a deadline runs.
  const deadline = live ? game.turn_deadline_at : null;
  useEffect(() => {
    setNow(Date.now());
    if (!deadline) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [deadline]);

  const left = now === null ? null : msLeft(deadline, now);

  // The server ends a timed-out game lazily; ask once when the clock runs out.
  useEffect(() => {
    if (left !== 0) return;
    const key = `${code}:${game.version}`;
    if (deadlineRefetched.current === key) return;
    deadlineRefetched.current = key;
    void refresh();
  }, [code, game.version, left, refresh]);

  const state = useMemo(() => gameToState(game), [game]);
  const shown = useMemo(() => (pending === null ? state : (play(state, pending) ?? state)), [pending, state]);
  const myTurn = game.status === 'active' && me !== null && me === game.turn;
  const playable = myTurn && !busy && left !== 0;

  const drop = async (col: number) => {
    if (!playable) return;
    setBusy(true);
    setPending(col);
    try {
      apply(await arbaaApi.move(code, col, game.moves.length));
    } catch (err) {
      notify.error(apiErrorMessage(err, 'تعذّر لعب الحركة.'));
      if (apiErrorStatus(err) === 409) void refresh();
    } finally {
      setPending(null);
      setBusy(false);
    }
  };

  const act = async (run: () => Promise<ArbaaGame>, failure: string, success?: string) => {
    setBusy(true);
    try {
      apply(await run());
      if (success) notify.success(success);
    } catch (err) {
      notify.error(apiErrorMessage(err, failure));
      if (apiErrorStatus(err) === 409) void refresh();
    } finally {
      setBusy(false);
    }
  };

  const resign = async () => {
    const early = game.moves.length < 2;
    const confirmed = await confirmDialog({
      title: 'الاستسلام؟',
      description: early
        ? 'لم يلعب الطرفان بعد، فتنتهي المباراة دون أن تُحتسب في التصنيف.'
        : 'ستخسر هذه المباراة وتُحتسب الخسارة في تصنيفك.',
      confirmText: 'استسلام',
      cancelText: 'متابعة اللعب',
      destructive: true,
    });
    if (confirmed) await act(() => arbaaApi.resign(code), 'تعذّر الاستسلام.');
  };

  const cancel = async () => {
    const confirmed = await confirmDialog({
      title: 'إلغاء الدعوة؟',
      description: 'لن يتمكن أحد من الانضمام إلى هذه المباراة بعد إلغائها.',
      confirmText: 'إلغاء المباراة',
      cancelText: 'إبقاؤها',
      destructive: true,
    });
    if (confirmed) await act(() => arbaaApi.cancel(code), 'تعذّر إلغاء المباراة.', 'أُلغيت المباراة.');
  };

  const join = () => act(() => arbaaApi.join(code), 'تعذّر الانضمام إلى المباراة.', 'انضممت إلى المباراة. بالتوفيق!');

  const share = async () => {
    const url = new URL(arbaaGamePath(code), window.location.origin).toString();
    const text =
      game.status === 'waiting'
        ? `تحدَّني في «الأربعة تربح» أونلاين على المساحة السورية (${PACE_LABEL[game.pace]}):`
        : `مباراة «الأربعة تربح»: ${nameOf(game, 1)} ضد ${nameOf(game, 2)}`;
    await shareOrCopy(
      { title: 'الأربعة تربح', text, url },
      { successMessage: game.status === 'waiting' ? 'نُسخ رابط الدعوة' : 'نُسخ رابط المباراة' },
    );
  };

  const countdown = left === null ? null : formatCountdown(left);
  const spectator = meLoaded && me === null;
  const statusSide: Player | null = game.status === 'active' ? game.turn : game.winner;

  return (
    <MainLayout>
      <GameShell
        slug="arbaa"
        width="narrow"
        rules={<ArbaaRules />}
        trail={[{ label: 'مباراة أونلاين' }]}
        subtitle={`مباراة أونلاين ${PACE_LABEL[game.pace]}`}
      >
        <HeaderPortal>
          {me !== null && game.status === 'active' && (
            <HeaderButton icon={Flag} onClick={() => void resign()} disabled={busy} title="الاستسلام وإنهاء المباراة">
              استسلام
            </HeaderButton>
          )}
          {me === 1 && game.status === 'waiting' && (
            <HeaderButton icon={X} onClick={() => void cancel()} disabled={busy} title="إلغاء الدعوة">
              إلغاء
            </HeaderButton>
          )}
          {user && meLoaded && myHandle && me === null && game.status === 'waiting' && (
            <HeaderButton icon={UserPlus} onClick={() => void join()} disabled={busy} title="الانضمام إلى المباراة">
              انضم
            </HeaderButton>
          )}
          <HeaderButton
            icon={Share2}
            onClick={() => void share()}
            title={game.status === 'waiting' ? 'نسخ رابط الدعوة أو مشاركته' : 'مشاركة رابط المباراة'}
          >
            <span className="max-sm:sr-only">{game.status === 'waiting' ? 'نسخ رابط الدعوة' : 'مشاركة'}</span>
          </HeaderButton>
          {!user && (
            <HeaderLink href={googleLoginHref(arbaaGamePath(code))} icon={LogIn}>
              تسجيل الدخول
            </HeaderLink>
          )}
        </HeaderPortal>

        <div className="mx-auto flex w-full max-w-[34rem] flex-col gap-4">
          <div className="grid grid-cols-1 gap-2 min-[25rem]:grid-cols-2">
            <PlayerCard game={game} side={1} me={me} countdown={countdown} />
            <PlayerCard game={game} side={2} me={me} countdown={countdown} />
          </div>

          {/* Whose turn; the result card below says how it ended. */}
          {live && (
            <div className="flex min-h-11 items-center gap-3 rounded-2xl border border-border bg-card px-4 py-2">
              {statusSide && (
                <span className="h-6 w-6 shrink-0">
                  <Disc player={statusSide} />
                </span>
              )}
              <p className="flex-1 text-sm font-bold">
                {busy && pending !== null ? 'جارٍ إرسال الحركة…' : statusText(game, me)}
              </p>
              {game.status === 'waiting' && countdown !== null && (
                <p className="text-xs text-muted-foreground">
                  تنتهي الدعوة بعد{' '}
                  <span dir="ltr" className="font-mono tabular-nums">
                    {countdown}
                  </span>
                </p>
              )}
            </div>
          )}

          {spectator && game.status !== 'waiting' && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Eye className="h-4 w-4 shrink-0" aria-hidden />
              تشاهد المباراة، واللوحة للعرض فقط.
            </p>
          )}

          {game.status === 'waiting' && me === null && meLoaded && (
            <div className="rounded-2xl border border-border bg-card p-4 text-sm">
              {!user ? (
                <>
                  <p>سجّل الدخول لتنضم إلى هذه المباراة.</p>
                  <a href={googleLoginHref(arbaaGamePath(code))} className={actionClass('primary', 'mt-3')}>
                    <LogIn className="h-4 w-4" aria-hidden />
                    سجّل الدخول للعب أونلاين
                  </a>
                </>
              ) : !myHandle ? (
                <>
                  <p>اختر اسماً مستعاراً أولاً، ثم عُد إلى هذا الرابط لتنضم.</p>
                  <Link href={ARBAA_LOBBY_PATH} className={actionClass('primary', 'mt-3')}>
                    اختيار اسم مستعار
                  </Link>
                </>
              ) : (
                <>
                  <p>
                    {nameOf(game, 1)} ينتظر خصماً. انضم لتلعب بالقرص الثاني.
                  </p>
                  <button type="button" onClick={() => void join()} disabled={busy} className={actionClass('primary', 'mt-3')}>
                    <UserPlus className="h-4 w-4" aria-hidden />
                    انضم إلى المباراة
                  </button>
                </>
              )}
            </div>
          )}

          {me === 1 && game.status === 'waiting' && (
            <p className="text-sm text-muted-foreground">
              أرسل رابط هذه الصفحة لمن تريد أن تلاعبه، أو انتظر لاعباً من قائمة المباريات المفتوحة. تبدأ المباراة حين ينضم.
            </p>
          )}

          {/* Screen readers hear each move and the result. */}
          <p className="sr-only" aria-live="polite">
            {announcement}
          </p>

          <ArbaaBoard
            state={shown}
            playable={playable}
            onDrop={(col) => void drop(col)}
            winning={winningCells(game, state)}
            label={
              myTurn
                ? 'لوحة اللعب: دورك، سبعة أعمدة مرقّمة من اليمين'
                : 'لوحة اللعب: سبعة أعمدة مرقّمة من اليمين'
            }
          />

          {syncError && (
            <p role="status" className="text-center text-xs text-destructive">
              تعذّر تحديث المباراة، نعيد المحاولة تلقائياً…
            </p>
          )}

          {!live && (
            <div className="flex gap-3 rounded-2xl border border-border bg-card p-4">
              {statusSide && (
                <span className="h-6 w-6 shrink-0">
                  <Disc player={statusSide} />
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold">{endText(game, me)}</p>
                {game.rating_change && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    تغيّر التصنيف: {nameOf(game, 1)} <Delta value={game.rating_change.one} />، {nameOf(game, 2)}{' '}
                    <Delta value={game.rating_change.two} />
                  </p>
                )}
                {game.status === 'finished' && !game.rated && game.end_reason !== 'aborted' && (
                  <p className="mt-1 text-xs text-muted-foreground">مباراة غير محتسبة في التصنيف.</p>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link href={ARBAA_LOBBY_PATH} className={actionClass('primary')}>
                    مباراة جديدة
                  </Link>
                  <Link href={ARBAA_LEADERBOARD_PATH} className={actionClass('quiet')}>
                    المتصدرون
                  </Link>
                </div>
              </div>
            </div>
          )}

          <p className="text-center text-xs text-muted-foreground">
            {myTurn
              ? 'تُسقط القرص بالنقر على العمود، أو بالأسهم وEnter، أو بالأرقام 1–7.'
              : live
                ? 'تتحدّث اللوحة تلقائياً مع كل حركة.'
                : 'انتهت المباراة.'}
            {game.moves.length > 0 && (
              <>
                {' '}
                الحركات: <span dir="ltr" className="font-mono tabular-nums">{game.moves}</span>
              </>
            )}
          </p>
        </div>
      </GameShell>
    </MainLayout>
  );
}
