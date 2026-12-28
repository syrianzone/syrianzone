import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { cardsApi } from '@/Domain/cards/api';
import type { CardStateBroadcast, CardTable } from '@/Domain/cards/types';
import { apiErrorMessage, apiErrorStatus } from '@/Lib/api';
import { notify } from '@/Lib/notify';
import { initEcho } from '@/echo';
import { describeChange, isLive, isNewer, msUntil } from './cardOnline';

/** Poll interval without a live socket (or while the tab is hidden), and with one. */
const POLL_FAST_MS = 2_000;
const POLL_SLOW_MS = 15_000;

interface EchoLike {
  channel: (name: string) => { listen: (event: string, callback: (payload: CardStateBroadcast) => void) => unknown };
  leave: (name: string) => void;
  connector?: { pusher?: { connection?: { state?: string } } };
}

function socketConnected(): boolean {
  if (typeof window === 'undefined') return false;
  const echo = (window as unknown as { Echo?: EchoLike }).Echo;
  return echo?.connector?.pusher?.connection?.state === 'connected';
}

/**
 * One online table kept current, for the card and race table pages alike:
 * the realtime channel (version only, so a newer one means fetch), a polling
 * fallback, a fetch when the table is due to act by itself, the turn
 * countdown, and `act` for the viewer's own writes. `describe` words what
 * changed for the polite live region.
 */
export function useOnlineTable(
  initial: CardTable,
  user: { id: number } | null,
  describe: (prev: CardTable | null, next: CardTable) => string = describeChange,
) {
  const [table, setTable] = useState<CardTable>(initial);
  const tableRef = useRef<CardTable>(initial);
  const skewRef = useRef(0);
  const [busy, setBusy] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const [syncError, setSyncError] = useState(false);
  const [now, setNow] = useState<number | null>(null);
  /** Whether the signed-in viewer has a games handle (null until known). */
  const [hasHandle, setHasHandle] = useState<boolean | null>(null);
  const dueFetched = useRef<string | null>(null);
  const describeRef = useRef(describe);
  describeRef.current = describe;

  const game = table.game;
  const api = useMemo(() => cardsApi(game), [game]);
  const code = table.code;

  const apply = useCallback((next: CardTable, own = false) => {
    const current = tableRef.current;
    // A doubling is kept secret, so the table keeps its version: only the answer to the player's own write tells it.
    if (!isNewer(current, next) && !(own && next.version === current.version)) return;
    tableRef.current = next;
    skewRef.current = Date.parse(next.server_now) - Date.now() || 0;
    setTable(next);
    const text = describeRef.current(current, next);
    if (text) setAnnouncement(text);
  }, []);

  useEffect(() => {
    skewRef.current = Date.parse(initial.server_now) - Date.now() || 0;
    apply(initial);
  }, [apply, initial]);

  const refresh = useCallback(async () => {
    try {
      apply(await api.table(tableRef.current.code));
      setSyncError(false);
    } catch {
      setSyncError(true);
    }
  }, [api, apply]);

  // Whether the viewer can sit: a signed-in account with a games handle.
  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    api
      .me({ signal: controller.signal })
      .then((me) => setHasHandle(me.player !== null))
      .catch(() => {
        if (!controller.signal.aborted) setHasHandle(false);
      });
    return () => controller.abort();
  }, [api, user]);

  // Realtime: the channel carries the version only; a newer one means fetch.
  useEffect(() => {
    let active = true;
    let echo: EchoLike | null = null;
    const channel = `cards.table.${code}`;
    initEcho()
      .then((instance: EchoLike | null) => {
        if (!active || !instance) return;
        echo = instance;
        instance.channel(channel).listen('.cards.state', (payload) => {
          if (payload && payload.version > tableRef.current.version) void refresh();
        });
      })
      .catch(() => {
        // No socket: the poll below keeps the table current.
      });
    return () => {
      active = false;
      echo?.leave(channel);
    };
  }, [code, refresh]);

  // Polling fallback: fast without a socket, slow with one; none once the table is over.
  const live = isLive(table);
  useEffect(() => {
    if (!live) return;
    let timer = 0;
    let stopped = false;
    const schedule = () => {
      const delay = socketConnected() || document.hidden ? POLL_SLOW_MS : POLL_FAST_MS;
      timer = window.setTimeout(async () => {
        await refresh();
        if (!stopped && isLive(tableRef.current)) schedule();
      }, delay);
    };
    const onVisible = () => {
      if (document.hidden) return;
      window.clearTimeout(timer);
      void refresh().then(() => {
        if (!stopped && isLive(tableRef.current)) schedule();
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

  // The table moves by itself (the computer, a timeout, the next deal) when it
  // is due; the server settles that on a read, so ask right then.
  const nextAt = live ? table.next_at : null;
  useEffect(() => {
    if (!nextAt) return;
    const key = `${table.version}:${nextAt}`;
    const wait = msUntil(nextAt, Date.now(), skewRef.current) ?? 0;
    const timer = window.setTimeout(() => {
      if (dueFetched.current === key) return;
      dueFetched.current = key;
      void refresh();
    }, wait + 120);
    return () => window.clearTimeout(timer);
  }, [nextAt, refresh, table.version]);

  // A countdown for the player on turn.
  const deadline = live ? table.deadline_at : null;
  useEffect(() => {
    setNow(Date.now());
    if (!deadline) return;
    const timer = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(timer);
  }, [deadline]);
  const timeLeft = now === null ? null : msUntil(deadline, now, skewRef.current);

  /** Run one write; a 409 (stale, not your turn) refetches. */
  const act = async (run: () => Promise<CardTable>, failure: string, success?: string) => {
    setBusy(true);
    try {
      apply(await run(), true);
      if (success) notify.success(success);
    } catch (err) {
      notify.error(apiErrorMessage(err, failure));
      if (apiErrorStatus(err) === 409) void refresh();
    } finally {
      setBusy(false);
    }
  };

  return { table, api, busy, announcement, syncError, hasHandle, timeLeft, act, refresh };
}

export type OnlineTable = ReturnType<typeof useOnlineTable>;
