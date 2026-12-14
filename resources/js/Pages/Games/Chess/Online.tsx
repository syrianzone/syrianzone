import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, usePage } from '@inertiajs/react';
import { Eye, Flag, FlipVertical2, Handshake, LogIn, Search, Share2, UserPlus, X } from 'lucide-react';

import MainLayout from '@/Layouts/MainLayout';
import { CHESS_LEADERBOARD_PATH, CHESS_LOBBY_PATH, chessApi, chessGamePath } from '@/Domain/chess/api';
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
import type { Move } from 'chess.js';
import { ChessRules } from '../_components/Chess';
import MatchReactions from '../_components/chess/MatchReactions';
import Matchmaking, { announceMatch } from '../_components/chess/Matchmaking';
import SoundToggle from '../_components/chess/SoundToggle';
import ResultDialog from '../_components/chess/ResultDialog';
import { moveSound, playChessSound } from '../_lib/chessSounds';
import Match from '../_components/chess/Match';
import PlayerStrip from '../_components/chess/PlayerStrip';
import { Delta, HandleLink, SideMark, actionClass } from '../_components/chess/parts';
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
  history,
}: {
  history: readonly Move[];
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
    <PlayerStrip side={side} active={toMove} history={history}
      name={ref ? <HandleLink player={ref} /> : 'بانتظار خصم…'}
      elo={ref?.rating}
      detail={
        <>
          {me === side && <span className="font-bold text-primary">أنت</span>}
          {change !== null && <Delta value={change} />}
          {game.draw_offer === side && game.status === 'active' && <> · يعرض التعادل</>}
        </>
      }
      clock={game.pace !== 'daily' || running ? (
        <span
          dir="ltr"
          className={cn(
            'shrink-0 rounded-md px-3 py-1 font-mono text-lg font-bold tabular-nums sm:text-2xl',
            running ? 'bg-foreground text-background' : 'bg-muted',
            running && shown < LOW_TIME_MS && game.pace !== 'daily' && 'sz-chess-clock--low bg-destructive/10',
          )}
          aria-label={`ساعة ${COLOUR_NAME[side]}: ${formatClock(shown)}`}
        >
          {game.pace === 'daily' ? formatCountdown(shown) : formatClock(shown)}
        </span>
      ) : null}
    />
  );
}

export default function Online({ game }: { game: ChessGame }) {
  // A new search can navigate directly between two games. Never reuse
  // pending moves, private reactions or the previous game's result in that case.
  return <OnlineGame key={game.code} game={game} />;
}

function OnlineGame({ game: initial }: { game: ChessGame }) {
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
  const [showResult, setShowResult] = useState(false);
  const [animatePly, setAnimatePly] = useState<number | null>(null);
  const [syncError, setSyncError] = useState(false);
  /** Null on the server and the first client render, so the clocks never mismatch on hydration. */
  const [now, setNow] = useState<number | null>(null);
  const deadlineRefetched = useRef<string | null>(null);

  const code = game.code;
  const me = sideOf(game, myHandle);

  /** Show `next` when it is newer than what is on screen, and announce what changed. */
  const apply = useCallback((next: ChessGame) => {
    const current = gameRef.current;
    if (current.code !== next.code || !isNewer(current, next)) return;
    gameRef.current = next;
    skewRef.current = clockSkew(next, Date.now());
    setGame(next);


    const mine = sideOf(next, myHandleRef.current);
    const lines: string[] = [];
    if (current.status === 'waiting' && next.status === 'active') {
      const opponent = other(next.creator);
      const joined = `انضم ${nameOf(next, opponent)}، وبدأت المباراة.`;
      lines.push(joined);
      announceMatch(next, myHandleRef.current);
    }
    if (next.moves.length > current.moves.length) {
      const result = replay(next.moves);
      const last = result.history.at(-1);
      if (last) {
        playChessSound(moveSound(last));
        if (last.color !== mine) setAnimatePly(next.moves.length);
      }
      for (const move of result.history.slice(current.moves.length)) lines.push(describeMove(move));
    }
    if (next.draw_offer && next.draw_offer !== current.draw_offer && mine && next.draw_offer !== mine) {
      const offer = `يعرض ${nameOf(next, next.draw_offer)} التعادل.`;
      lines.push(offer);
      notify.info(offer);
      playChessSound('message');
    }
    if (isLive(current) && !isLive(next)) {
      lines.push(endText(next, mine));
      if (next.status === 'finished' && next.end_reason !== 'aborted') setShowResult(true);
      else if (next.end_reason === 'expired') playChessSound('warning');
    }
    if (lines.length) setAnnouncement(lines.join(' '));
  }, []);

  // A same-game refresh can supply a newer server snapshot.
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
  const waiting = game.status === 'waiting';
  useEffect(() => {
    if (!live) return;
    let timer = 0;
    let stopped = false;
    const schedule = () => {
      // Catch a join between the initial render and socket subscription.
      const delay = !waiting && (socketConnected() || document.hidden) ? POLL_SLOW_MS : POLL_FAST_MS;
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
  }, [code, live, refresh, waiting]);

  // The clocks: ten ticks a second while one runs, so tenths show near the end.
  const deadline = live ? game.turn_deadline_at : null;
  useEffect(() => {
    setNow(Date.now());
    if (!deadline) return;
    const timer = window.setInterval(() => setNow(Date.now()), waiting ? 250 : game.pace === 'daily' ? 1000 : 100);
    return () => window.clearInterval(timer);
  }, [deadline, game.pace, waiting]);

  const clocks = now === null ? null : clockAt(game, now, skewRef.current);
  const firstMove = now === null ? null : firstMoveLeft(game, now, skewRef.current);
  const waitingLeft = now === null || game.status !== 'waiting' || !game.turn_deadline_at ? null : Math.max(0, Date.parse(game.turn_deadline_at) - (now + skewRef.current));
  const runningLeft = clocks && game.clock.running ? clocks[game.clock.running] : null;
  const outOfTime = runningLeft === 0 || firstMove === 0 || waitingLeft === 0;

  const lowTime = game.clock.running === me && me !== null && runningLeft !== null && runningLeft < LOW_TIME_MS;
  useEffect(() => {
    if (lowTime) playChessSound('warning');
  }, [lowTime]);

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
      if (success) notify.message(success);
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
      title: 'إيقاف البحث؟',
      description: 'يمكنك البحث مجدداً متى شئت. لن يتغيّر تصنيفك.',
      confirmText: 'إيقاف البحث',
      cancelText: 'متابعة البحث',
      destructive: true,
    });
    if (confirmed) await act(() => chessApi.cancel(code), 'تعذّر إلغاء المباراة.', 'أُلغيت المباراة.');
  };

  const join = () => act(() => chessApi.join(code), 'تعذّر الانضمام إلى المباراة.');

  const draw = (action: 'offer' | 'accept' | 'decline') =>
    act(
      () => chessApi.draw(code, action),
      'تعذّر تنفيذ طلب التعادل.',
      action === 'offer' ? 'أُرسل عرض التعادل.' : action === 'decline' ? 'رفضتَ عرض التعادل.' : undefined,
    );

  const share = async () => {
    const url = new URL(chessGamePath(code), window.location.origin).toString();
    const text =
      game.status === 'waiting'
        ? `تحدَّني في الشطرنج أونلاين على المساحة السورية (${PACE_LABEL[game.pace]}):`
        : `مباراة شطرنج: ${nameOf(game, 'w')} ضد ${nameOf(game, 'b')}`;
    await shareOrCopy(
      { title: 'شطرنج', text, url },
      { successMessage: game.status === 'waiting' ? 'نُسخ رابط الدعوة' : 'نُسخ رابط المباراة' },
    );
  };

  const resultSeat = (side: ChessSide) => ({
    name: nameOf(game, side),
    elo: playerRef(game, side)?.rating,
    delta: ratingChangeFor(game, side),
  });
  const playAgain = me && myHandle && game.pace !== 'daily'
    ? <Matchmaking handle={myHandle} retry={game.pace} />
    : <Link href={CHESS_LOBBY_PATH} className={actionClass('primary')}>مباراة جديدة</Link>;

  const spectator = meLoaded && me === null;
  const orientation: ChessSide = flipped ? 'b' : 'w';
  const offeredToMe = me !== null && game.status === 'active' && game.draw_offer === other(me);
  const clockOf = (side: ChessSide) => (clocks ? clocks[side] : null);

  return (
    <MainLayout>
      <GameShell
        slug="chess"
        width="default"
        palette="chess-room"
        scrollActionsOnMobile
        rules={<ChessRules />}
        trail={[{ label: 'مباراة أونلاين' }]}
        subtitle={`مباراة أونلاين ${PACE_LABEL[game.pace]}`}
      >
        <SoundToggle />
        {showResult && meLoaded && (
          <ResultDialog
            winner={game.winner}
            me={me}
            reason={endText(game, null)}
            seats={{ w: resultSeat('w'), b: resultSeat('b') }}
            action={playAgain}
          />
        )}
        <Match
          animateLastMove={animatePly === shown.history.length && !pending}
          history={shown.history}
          fen={shown.chess.fen()}
          orientation={orientation}
          movable={playable ? me : null}
          onMove={(uci) => void move(uci)}
          label={myTurn ? `رقعة الشطرنج: دورك، تلعب بـ${COLOUR_NAME[me]}` : 'رقعة الشطرنج'}
          player={(side, history) => (
            <PlayerBar game={game} side={side} me={me} clock={clockOf(side)} history={history} />
          )}
          actions={
            <>
              <MatchReactions game={game} me={me} orientation={orientation} />
              {me !== null && game.status === 'active' && (
                <>
                  <HeaderButton icon={Flag} onClick={() => void resign()} disabled={busy} title="الاستسلام وإنهاء المباراة">
                    {game.moves.length < 2 ? 'إلغاء' : 'استسلام'}
                  </HeaderButton>
                  {game.moves.length >= 2 && game.draw_offer !== me && !offeredToMe && (
                    <HeaderButton icon={Handshake} onClick={() => void draw('offer')} disabled={busy} title="عرض التعادل على الخصم">
                      <span>عرض تعادل</span>
                    </HeaderButton>
                  )}
                </>
              )}
              <HeaderButton icon={FlipVertical2} onClick={() => setFlipped((f) => !f)} title="قلب الرقعة">
                <span>قلب</span>
              </HeaderButton>
              <HeaderButton
                icon={Share2}
                onClick={() => void share()}
                title={game.status === 'waiting' ? 'نسخ رابط الدعوة أو مشاركته' : 'مشاركة رابط المباراة'}
              >
                <span>{game.status === 'waiting' ? 'نسخ رابط الدعوة' : 'مشاركة'}</span>
              </HeaderButton>
              {!user && game.status !== 'waiting' && (
                <HeaderLink href={googleLoginHref(chessGamePath(code))} icon={LogIn}>
                  تسجيل الدخول
                </HeaderLink>
              )}
            </>
          }
        >
          {/* Whose turn; the result card below says how it ended. */}
          {live && !(waiting && me === game.creator) && (
            <div className="flex min-h-14 items-center gap-3 bg-background/40 px-4 py-2">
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
                  ينتهي البحث بعد{' '}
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
            <p className="flex items-center gap-2 px-4 py-3 text-sm text-muted-foreground">
              <Eye className="h-4 w-4 shrink-0" aria-hidden />
              تشاهد المباراة، والرقعة للعرض فقط.
            </p>
          )}

          {game.status === 'waiting' && me === null && meLoaded && (
            <div className="rounded-2xl border border-border bg-card p-4 text-sm">
              {!user ? (
                <>
                  <p>سجّل الدخول لتنضم إلى هذه المباراة.</p>
                  <a href={googleLoginHref(chessGamePath(code))} className={actionClass('primary', 'mt-3')}>
                    <LogIn className="h-4 w-4" aria-hidden />
                    سجّل الدخول للعب أونلاين
                  </a>
                </>
              ) : !myHandle ? (
                <>
                  <p>اختر اسماً مستعاراً أولاً، ثم عُد إلى هذا الرابط لتنضم.</p>
                  <Link href={CHESS_LOBBY_PATH} className={actionClass('primary', 'mt-3')}>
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

          {me === game.creator && waiting && (
            <section className="flex flex-col items-center gap-3 p-5 text-center" aria-labelledby="chess-search-title">
              <div className="relative grid size-16 place-items-center rounded-full bg-primary/10 text-primary">
                <span aria-hidden className="absolute inset-0 rounded-full border-2 border-primary/30 border-t-primary motion-safe:animate-spin" />
                <Search className="size-7" aria-hidden />
              </div>
              <h2 id="chess-search-title" aria-live="polite" className="text-xl font-extrabold">
                {waitingLeft === 0 ? 'انتهى وقت البحث' : 'جارٍ البحث عن خصم…'}
              </h2>
              <span dir="ltr" role="timer" className="font-mono text-3xl font-bold tabular-nums">
                {formatCountdown(waitingLeft ?? 60_000)}
              </span>
              <p className="text-sm text-muted-foreground">تبدأ المباراة تلقائياً عند العثور على خصم.</p>
              {waitingLeft === 0 ? (
                <Link href={CHESS_LOBBY_PATH} className={actionClass('quiet')}>العودة إلى الردهة</Link>
              ) : (
                <button type="button" className={actionClass('quiet')} disabled={busy} onClick={() => void cancel()}>
                  <X className="size-4" aria-hidden /> إيقاف البحث
                </button>
              )}
            </section>
          )}

          {/* Screen readers hear each move and the result. */}
          <p className="sr-only" aria-live="polite">
            {announcement}
          </p>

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
                  {playAgain}
                  {me && <Link href={CHESS_LOBBY_PATH} className={actionClass('quiet')}>تغيير الوقت</Link>}
                  <Link href={CHESS_LEADERBOARD_PATH} className={actionClass('quiet')}>
                    المتصدرون
                  </Link>
                </div>
              </div>
            </div>
          )}

        </Match>
      </GameShell>
    </MainLayout>
  );
}
