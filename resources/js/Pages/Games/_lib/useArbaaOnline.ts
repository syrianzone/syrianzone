import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { arbaaApi } from '@/Domain/arbaa/api';
import type { ArbaaGame, ArbaaStateBroadcast } from '@/Domain/arbaa/types';
import { apiErrorMessage, apiErrorStatus } from '@/Lib/api';
import { notify } from '@/Lib/notify';
import { initEcho } from '@/echo';
import { play, type ArbaaState, type Player } from './arbaa';
import { describeNewMoves, endText, gameToState, isLive, isNewer, msLeft, nameOf, sideOf } from './arbaaOnline';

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

export interface ArbaaOnline {
  game: ArbaaGame;
  /** The board, with the reader's own sweet already in it while it is being sent. */
  shown: ArbaaState;
  /** The viewer's side; null for a spectator. */
  me: Player | null;
  myHandle: string | null;
  meLoaded: boolean;
  live: boolean;
  /** Milliseconds left of the turn, or of the invitation. */
  left: number | null;
  playable: boolean;
  busy: boolean;
  announcement: string;
  syncError: boolean;
  drop: (col: number) => Promise<void>;
  /** Run a request that answers with the game, and show what it answers or why it failed. */
  act: (run: () => Promise<ArbaaGame>, failure: string, success?: string) => Promise<void>;
}

/** One online game of «الأربعة تربح»: the server is the referee, and this keeps the page on its latest word. */
export function useArbaaOnline(initial: ArbaaGame, signedIn: boolean): ArbaaOnline {
  const [game, setGame] = useState<ArbaaGame>(initial);
  const gameRef = useRef<ArbaaGame>(initial);
  /** The viewer's handle; null for a guest, before /me answers, or without one. */
  const [myHandle, setMyHandle] = useState<string | null>(null);
  const [meLoaded, setMeLoaded] = useState(!signedIn);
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
    if (!signedIn) return;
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
  }, [signedIn]);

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
  const playable = game.status === 'active' && me !== null && me === game.turn && !busy && left !== 0;

  const drop = async (col: number): Promise<void> => {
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

  const act = async (run: () => Promise<ArbaaGame>, failure: string, success?: string): Promise<void> => {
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

  return { game, shown, me, myHandle, meLoaded, live, left, playable, busy, announcement, syncError, drop, act };
}
