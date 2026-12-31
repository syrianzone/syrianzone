import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { chessApi } from '@/Domain/chess/api';
import type { ChessGame, ChessSide, ChessStateBroadcast } from '@/Domain/chess/types';
import { apiErrorMessage, apiErrorStatus } from '@/Lib/api';
import { notify } from '@/Lib/notify';
import { initEcho } from '@/echo';
import { announceMatch } from '../_components/chess/Matchmaking';
import { describeMove, other, replay, type Replay } from './chess';
import { clockAt, clockSkew, endText, firstMoveLeft, isLive, isNewer, nameOf, sideOf } from './chessOnline';
import { playMove } from './chessSounds';
import { playSound } from './gameSounds';

/** Poll interval without a live socket (or while the tab is hidden), and with one. */
const POLL_FAST_MS = 2_000;
const POLL_SLOW_MS = 15_000;
/** Below this a running clock turns red. */
export const LOW_TIME_MS = 20_000;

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

export interface ChessOnline {
  game: ChessGame;
  /** The game with the reader's own move already in it while it is being sent. */
  shown: Replay;
  /** The viewer's side; null for a spectator. */
  me: ChessSide | null;
  myHandle: string | null;
  meLoaded: boolean;
  live: boolean;
  /** Each side's time left (ms); null until the page runs in the browser. */
  clocks: Record<ChessSide, number> | null;
  /** Time left (ms) for the first move, which no clock counts. */
  firstMove: number | null;
  /** Time left (ms) of the search for an opponent. */
  waitingLeft: number | null;
  playable: boolean;
  busy: boolean;
  announcement: string;
  syncError: boolean;
  move: (uci: string) => Promise<void>;
  /** Run a request that answers with the game, and show what it answers or why it failed. */
  act: (run: () => Promise<ChessGame>, failure: string, success?: string) => Promise<void>;
}

/** One online game of chess: the server is the referee, and this keeps the page on its latest word. */
export function useChessOnline(initial: ChessGame, signedIn: boolean): ChessOnline {
  const [game, setGame] = useState<ChessGame>(initial);
  const gameRef = useRef<ChessGame>(initial);
  /** Server clock minus this device's clock, measured when the shown game arrived. */
  const skewRef = useRef(0);
  const [myHandle, setMyHandle] = useState<string | null>(null);
  const [meLoaded, setMeLoaded] = useState(!signedIn);
  const myHandleRef = useRef<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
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
        playMove(last, mine ?? 'w');
      }
      for (const move of result.history.slice(current.moves.length)) lines.push(describeMove(move));
    }
    if (next.draw_offer && next.draw_offer !== current.draw_offer && mine && next.draw_offer !== mine) {
      const offer = `يعرض ${nameOf(next, next.draw_offer)} التعادل.`;
      lines.push(offer);
      notify.info(offer);
      playSound('message');
    }
    if (isLive(current) && !isLive(next)) {
      lines.push(endText(next, mine));
      if (next.end_reason === 'expired') playSound('tick');
    }
    if (lines.length) setAnnouncement(lines.join(' '));
  }, []);

  // A visit to the same game can bring a newer state.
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
    if (!signedIn) return;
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
  }, [signedIn]);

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
    if (lowTime) playSound('tick');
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
  const playable = game.status === 'active' && me !== null && me === game.turn && !busy && !outOfTime;

  const move = async (uci: string): Promise<void> => {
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

  const act = async (run: () => Promise<ChessGame>, failure: string, success?: string): Promise<void> => {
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

  return { game, shown, me, myHandle, meLoaded, live, clocks, firstMove, waitingLeft, playable, busy, announcement, syncError, move, act };
}
