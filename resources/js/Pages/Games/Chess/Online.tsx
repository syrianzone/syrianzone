import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, usePage } from '@inertiajs/react';
import { Eye, Flag, FlipVertical2, Handshake, LogIn, Share2, UserPlus, X } from 'lucide-react';

import MainLayout from '@/Layouts/MainLayout';
import { CHESS_LEADERBOARD_PATH, chessApi } from '@/Domain/chess/api';
import type { ChessGame, ChessSide, ChessStateBroadcast } from '@/Domain/chess/types';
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
import { ChessRules } from '../_components/Chess';
import ChessBoard from '../_components/chess/ChessBoard';
import ChessTable from '../_components/chess/ChessTable';
import { Delta, HandleLink, Rating, SideMark, actionClass } from '../_components/chess/parts';
import { COLOUR_NAME, describeMove, other, replay } from '../_lib/chess';
import {
  PACE_LABEL,
  clockAt,
  clockSkew,
  endText,
  firstMoveLeft,
  formatClock,
  formatCountdown,
  isLive,
  isNewer,
  nameOf,
  playerRef,
  ratingChangeFor,
  sideOf,
  statusText,
} from '../_lib/chessOnline';
import { useChessEdition } from '../_components/chess/edition';
import './styles.css';

/** Poll interval without a live socket (or while the tab is hidden), and with one. */
const POLL_FAST_MS = 2_000;
const POLL_SLOW_MS = 15_000;
/** Below this a running clock turns red. */
const LOW_TIME_MS = 20_000;

interface EchoLike {
  channel: (name: string) => { listen: (event: string, callback: (payload: ChessStateBroadcast) => void) => unknown };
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

function PlayerBar({
  game,
  side,
  me,
  clock,
}: {
  game: ChessGame;
  side: ChessSide;
  me: ChessSide | null;
  /** Time left (ms), or null on the server's first render. */
  clock: number | null;
}) {
  const ref = playerRef(game, side);
  const toMove = game.status === 'active' && game.turn === side;
  const running = toMove && game.clock.running === side;
  const change = ratingChangeFor(game, side);
  const shown = clock ?? (side === 'w' ? game.clock.white_ms : game.clock.black_ms);
  return (
    <div
      className={cn(
        'flex min-w-0 items-center gap-2.5 rounded-2xl border bg-card px-3 py-2',
        toMove ? 'border-primary ring-1 ring-primary' : 'border-border',
      )}
    >
      <SideMark side={side} className="h-8 w-8" />
      <div className="min-w-0 flex-1 text-sm">
        <p className="flex min-w-0 items-center gap-1.5">
          {ref ? <HandleLink player={ref} className="truncate" /> : <span className="text-muted-foreground">بانتظار خصم…</span>}
          {me === side && <span className="shrink-0 rounded-md bg-primary/10 px-1.5 text-xs font-bold text-primary">أنت</span>}
        </p>
        <p className="text-xs text-muted-foreground">
          {COLOUR_NAME[side]}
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
          {game.draw_offer === side && game.status === 'active' && <> · يعرض التعادل</>}
        </p>
      </div>
      {game.pace !== 'daily' || running ? (
        <span
          dir="ltr"
          className={cn(
            'shrink-0 rounded-lg px-2 py-1 font-mono text-base font-bold tabular-nums',
            running ? 'bg-primary text-primary-foreground' : 'bg-muted',
            running && shown < LOW_TIME_MS && game.pace !== 'daily' && 'sz-chess-clock--low bg-destructive/10',
          )}
          aria-label={`ساعة ${COLOUR_NAME[side]}: ${formatClock(shown)}`}
        >
          {game.pace === 'daily' ? formatCountdown(shown) : formatClock(shown)}
        </span>
      ) : null}
    </div>
  );
}

export default function Online({ game: initial }: { game: ChessGame }) {
  const { edition, gamePath, lobbyPath } = useChessEdition();
  const user = usePage<{ auth?: { user: { id: number } | null } }>().props.auth?.user ?? null;
  const [game, setGame] = useState<ChessGame>(initial);
  const gameRef = useRef<ChessGame>(initial);
  /** Server clock minus this device's clock, measured when the shown game arrived. */
  const skewRef = useRef(0);
  const [myHandle, setMyHandle] = useState<string | null>(null);
  const [meLoaded, setMeLoaded] = useState(!user);
  const myHandleRef = useRef<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const [syncError, setSyncError] = useState(false);
  /** Null on the server and the first client render, so the clocks never mismatch on hydration. */
  const [now, setNow] = useState<number | null>(null);
  const deadlineRefetched = useRef<string | null>(null);

  const code = game.code;
  const me = sideOf(game, myHandle);

  /** Show `next` when it is newer than what is on screen, and announce what changed. */
  const apply = useCallback((next: ChessGame) => {
    const current = gameRef.current;
    if (!isNewer(current, next)) return;
    gameRef.current = next;
    skewRef.current = clockSkew(next, Date.now());
    setGame(next);
    if (current.code !== next.code) return;

    const mine = sideOf(next, myHandleRef.current);
    const lines: string[] = [];
    if (current.status === 'waiting' && next.status === 'active') {
      const opponent = other(next.creator);
      const joined = `انضم ${nameOf(next, opponent)}، وبدأت المباراة.`;
      lines.push(joined);
      if (mine === next.creator) notify.info(joined);
    }
    if (next.moves.length > current.moves.length) {
      const result = replay(next.moves);
      for (const move of result.history.slice(current.moves.length)) lines.push(describeMove(move));
    }
    if (next.draw_offer && next.draw_offer !== current.draw_offer && mine && next.draw_offer !== mine) {
      const offer = `يعرض ${nameOf(next, next.draw_offer)} التعادل.`;
      lines.push(offer);
      notify.info(offer);
    }
    if (isLive(current) && !isLive(next)) lines.push(endText(next, mine));
    if (lines.length) setAnnouncement(lines.join(' '));
  }, []);

  // Inertia reuses this component when it visits another game.
  useEffect(() => {
    skewRef.current = clockSkew(initial, Date.now());
    apply(initial);
  }, [apply, initial]);

  const refresh = useCallback(async () => {
    try {
      apply(await chessApi.game(gameRef.current.code));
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
    chessApi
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

  // Black sees the board from its own side.
  useEffect(() => {
    setFlipped(me === 'b');
  }, [me]);

  // Realtime: the public channel pushes every new state.
  useEffect(() => {
    let active = true;
    let echo: EchoLike | null = null;
    const channel = `chess.game.${code}`;
    initEcho()
      .then((instance: EchoLike | null) => {
        if (!active || !instance) return;
        echo = instance;
        instance.channel(channel).listen('.chess.state', (payload) => {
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

  // The clocks: ten ticks a second while one runs, so tenths show near the end.
  const deadline = live ? game.turn_deadline_at : null;
  useEffect(() => {
    setNow(Date.now());
    if (!deadline) return;
    const timer = window.setInterval(() => setNow(Date.now()), game.pace === 'daily' ? 1000 : 100);
    return () => window.clearInterval(timer);
  }, [deadline, game.pace]);

  const clocks = now === null ? null : clockAt(game, now, skewRef.current);
  const firstMove = now === null ? null : firstMoveLeft(game, now, skewRef.current);
  const waitingLeft = now === null || game.status !== 'waiting' || !game.turn_deadline_at ? null : Math.max(0, Date.parse(game.turn_deadline_at) - (now + skewRef.current));
  const runningLeft = clocks && game.clock.running ? clocks[game.clock.running] : null;
  const outOfTime = runningLeft === 0 || firstMove === 0 || waitingLeft === 0;

  // The server ends a timed-out game lazily; ask once when a clock runs out.
  useEffect(() => {
    if (!outOfTime) return;
    const key = `${code}:${game.version}`;
    if (deadlineRefetched.current === key) return;
    deadlineRefetched.current = key;
    void refresh();
  }, [code, game.version, outOfTime, refresh]);

  const position = useMemo(() => replay(game.moves), [game.moves]);
  /** The position with the move being sent, so the piece lands at once. */
  const shown = useMemo(() => {
    if (pending === null) return position;
    const next = replay([...game.moves, pending]);
    return next.illegalAt === null ? next : position;
  }, [game.moves, pending, position]);
  const lastMove = shown.history[shown.history.length - 1] ?? null;
  const myTurn = game.status === 'active' && me !== null && me === game.turn;
  const playable = myTurn && !busy && !outOfTime;

  const move = async (uci: string) => {
    if (!playable) return;
    setBusy(true);
    setPending(uci);
    try {
      apply(await chessApi.move(code, uci, game.moves.length));
    } catch (err) {
      notify.error(apiErrorMessage(err, 'تعذّر لعب النقلة.'));
      if (apiErrorStatus(err) === 409) void refresh();
    } finally {
      setPending(null);
      setBusy(false);
    }
  };

  const act = async (run: () => Promise<ChessGame>, failure: string, success?: string) => {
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
      title: early ? 'إلغاء المباراة؟' : 'الاستسلام؟',
      description: early
        ? 'لم يلعب الطرفان بعد، فتنتهي المباراة دون أن تُحتسب في التصنيف.'
        : 'ستخسر هذه المباراة وتُحتسب الخسارة في تصنيفك.',
      confirmText: early ? 'إلغاء المباراة' : 'استسلام',
      cancelText: 'متابعة اللعب',
      destructive: true,
    });
    if (confirmed) await act(() => chessApi.resign(code), 'تعذّر الاستسلام.');
  };

  const cancel = async () => {
    const confirmed = await confirmDialog({
      title: 'إلغاء الدعوة؟',
      description: 'لن يتمكن أحد من الانضمام إلى هذه المباراة بعد إلغائها.',
      confirmText: 'إلغاء المباراة',
      cancelText: 'إبقاؤها',
      destructive: true,
    });
    if (confirmed) await act(() => chessApi.cancel(code), 'تعذّر إلغاء المباراة.', 'أُلغيت المباراة.');
  };

  const join = () => act(() => chessApi.join(code), 'تعذّر الانضمام إلى المباراة.', 'انضممت إلى المباراة. بالتوفيق!');

  const draw = (action: 'offer' | 'accept' | 'decline') =>
    act(
      () => chessApi.draw(code, action),
      'تعذّر تنفيذ طلب التعادل.',
      action === 'offer' ? 'أُرسل عرض التعادل.' : action === 'decline' ? 'رفضتَ عرض التعادل.' : undefined,
    );

  const share = async () => {
    const url = new URL(gamePath(code), window.location.origin).toString();
    const text =
      game.status === 'waiting'
        ? `تحدَّني في الشطرنج أونلاين على المساحة السورية (${PACE_LABEL[game.pace]}):`
        : `مباراة شطرنج: ${nameOf(game, 'w')} ضد ${nameOf(game, 'b')}`;
    await shareOrCopy(
      { title: edition?.title ?? 'شطرنج', text, url },
      { successMessage: game.status === 'waiting' ? 'نُسخ رابط الدعوة' : 'نُسخ رابط المباراة' },
    );
  };

  const spectator = meLoaded && me === null;
  const orientation: ChessSide = flipped ? 'b' : 'w';
  const top: ChessSide = orientation === 'w' ? 'b' : 'w';
  const offeredToMe = me !== null && game.status === 'active' && game.draw_offer === other(me);
  const clockOf = (side: ChessSide) => (clocks ? clocks[side] : null);

  return (
    <MainLayout>
      <GameShell
        slug="chess"
        edition={edition}
        width={edition ? 'default' : 'narrow'}
        rules={<ChessRules />}
        trail={[{ label: 'مباراة أونلاين' }]}
        subtitle={`مباراة أونلاين ${PACE_LABEL[game.pace]}`}
      >
        <HeaderPortal>
          {me !== null && game.status === 'active' && (
            <>
              <HeaderButton icon={Flag} onClick={() => void resign()} disabled={busy} title="الاستسلام وإنهاء المباراة">
                {game.moves.length < 2 ? 'إلغاء' : 'استسلام'}
              </HeaderButton>
              {game.moves.length >= 2 && game.draw_offer !== me && !offeredToMe && (
                <HeaderButton icon={Handshake} onClick={() => void draw('offer')} disabled={busy} title="عرض التعادل على الخصم">
                  <span className="max-sm:sr-only">عرض تعادل</span>
                </HeaderButton>
              )}
            </>
          )}
          {me === game.creator && game.status === 'waiting' && (
            <HeaderButton icon={X} onClick={() => void cancel()} disabled={busy} title="إلغاء الدعوة">
              إلغاء
            </HeaderButton>
          )}
          {user && meLoaded && myHandle && me === null && game.status === 'waiting' && (
            <HeaderButton icon={UserPlus} onClick={() => void join()} disabled={busy} title="الانضمام إلى المباراة">
              انضم
            </HeaderButton>
          )}
          <HeaderButton icon={FlipVertical2} onClick={() => setFlipped((f) => !f)} title="قلب الرقعة">
            <span className="max-sm:sr-only">قلب</span>
          </HeaderButton>
          <HeaderButton
            icon={Share2}
            onClick={() => void share()}
            title={game.status === 'waiting' ? 'نسخ رابط الدعوة أو مشاركته' : 'مشاركة رابط المباراة'}
          >
            <span className="max-sm:sr-only">{game.status === 'waiting' ? 'نسخ رابط الدعوة' : 'مشاركة'}</span>
          </HeaderButton>
          {!user && (
            <HeaderLink href={googleLoginHref(gamePath(code))} icon={LogIn}>
              تسجيل الدخول
            </HeaderLink>
          )}
        </HeaderPortal>

        <ChessTable
          online
          history={position.history}
          shown={shown.history}
          ending={game.end_reason}
          waiting={game.status === 'waiting'}
          drawOffer={game.draw_offer !== null}
          hint={myTurn
            ? 'المس القطعة ثم الخانة، أو اسحبها. الأسهم وEnter تعمل أيضاً.'
            : live ? 'تتحدّث الرقعة تلقائياً مع كل نقلة.' : 'انتهت المباراة.'}
        >
          {/* Whose turn; the result card below says how it ended. */}
          {live && (
            <div className="flex min-h-11 items-center gap-3 rounded-2xl border border-border bg-card px-4 py-2">
              <SideMark side={game.status === 'active' ? game.turn : game.creator} className="h-6 w-6" />
              <p className="flex-1 text-sm font-bold">
                {busy && pending !== null
                  ? 'جارٍ إرسال النقلة…'
                  : `${statusText(game, me)}${game.status === 'active' && position.chess.inCheck() ? ' — كش!' : ''}`}
              </p>
              {firstMove !== null && (
                <p className="text-xs text-muted-foreground">
                  للنقلة الأولى{' '}
                  <span dir="ltr" className="font-mono tabular-nums">
                    {formatCountdown(firstMove)}
                  </span>
                </p>
              )}
              {waitingLeft !== null && (
                <p className="text-xs text-muted-foreground">
                  تنتهي الدعوة بعد{' '}
                  <span dir="ltr" className="font-mono tabular-nums">
                    {formatCountdown(waitingLeft)}
                  </span>
                </p>
              )}
            </div>
          )}

          {offeredToMe && (
            <div role="status" className="flex flex-wrap items-center gap-2 rounded-2xl border border-primary bg-primary/5 px-4 py-3 text-sm">
              <Handshake className="h-5 w-5 shrink-0 text-primary" aria-hidden />
              <p className="min-w-0 flex-1 font-bold">يعرض {nameOf(game, other(me))} التعادل.</p>
              <button type="button" onClick={() => void draw('accept')} disabled={busy} className={actionClass('primary')}>
                قبول
              </button>
              <button type="button" onClick={() => void draw('decline')} disabled={busy} className={actionClass('quiet')}>
                رفض
              </button>
            </div>
          )}

          {spectator && game.status !== 'waiting' && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Eye className="h-4 w-4 shrink-0" aria-hidden />
              تشاهد المباراة، والرقعة للعرض فقط.
            </p>
          )}

          {game.status === 'waiting' && me === null && meLoaded && (
            <div className="rounded-2xl border border-border bg-card p-4 text-sm">
              {!user ? (
                <>
                  <p>سجّل الدخول لتنضم إلى هذه المباراة.</p>
                  <a href={googleLoginHref(gamePath(code))} className={actionClass('primary', 'mt-3')}>
                    <LogIn className="h-4 w-4" aria-hidden />
                    سجّل الدخول للعب أونلاين
                  </a>
                </>
              ) : !myHandle ? (
                <>
                  <p>اختر اسماً مستعاراً أولاً، ثم عُد إلى هذا الرابط لتنضم.</p>
                  <Link href={lobbyPath} className={actionClass('primary', 'mt-3')}>
                    اختيار اسم مستعار
                  </Link>
                </>
              ) : (
                <>
                  <p>
                    {nameOf(game, game.creator)} ينتظر خصماً. انضم لتلعب بـ{COLOUR_NAME[other(game.creator)]}.
                  </p>
                  <button type="button" onClick={() => void join()} disabled={busy} className={actionClass('primary', 'mt-3')}>
                    <UserPlus className="h-4 w-4" aria-hidden />
                    انضم إلى المباراة
                  </button>
                </>
              )}
            </div>
          )}

          {me === game.creator && game.status === 'waiting' && (
            <p className="text-sm text-muted-foreground">
              أرسل رابط هذه الصفحة لمن تريد أن تلاعبه، أو انتظر لاعباً من قائمة المباريات المفتوحة. تبدأ المباراة حين ينضم.
            </p>
          )}

          {/* Screen readers hear each move and the result. */}
          <p className="sr-only" aria-live="polite">
            {announcement}
          </p>

          <PlayerBar game={game} side={top} me={me} clock={clockOf(top)} />
          <ChessBoard
            fen={shown.chess.fen()}
            orientation={orientation}
            movable={playable ? me : null}
            onMove={(uci) => void move(uci)}
            lastMove={lastMove ? { from: lastMove.from, to: lastMove.to } : null}
            label={myTurn ? `رقعة الشطرنج: دورك، تلعب بـ${COLOUR_NAME[me]}` : 'رقعة الشطرنج'}
          />
          <PlayerBar game={game} side={other(top)} me={me} clock={clockOf(other(top))} />

          {syncError && (
            <p role="status" className="text-center text-xs text-destructive">
              تعذّر تحديث المباراة، نعيد المحاولة تلقائياً…
            </p>
          )}

          {!live && (
            <div className="flex gap-3 rounded-2xl border border-border bg-card p-4">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold">{endText(game, me)}</p>
                {game.rating_change && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    تغيّر التصنيف: {nameOf(game, 'w')} <Delta value={game.rating_change.white} />، {nameOf(game, 'b')}{' '}
                    <Delta value={game.rating_change.black} />
                  </p>
                )}
                {game.status === 'finished' && !game.rated && game.end_reason !== 'aborted' && (
                  <p className="mt-1 text-xs text-muted-foreground">مباراة غير محتسبة في التصنيف.</p>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  <Link href={lobbyPath} className={actionClass('primary')}>
                    مباراة جديدة
                  </Link>
                  <Link href={CHESS_LEADERBOARD_PATH} className={actionClass('quiet')}>
                    المتصدرون
                  </Link>
                </div>
              </div>
            </div>
          )}
        </ChessTable>
      </GameShell>
    </MainLayout>
  );
}
