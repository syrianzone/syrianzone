import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchStories } from '@/Domain/newsMap/api';
import { withFresh } from '@/Domain/newsMap/select';
import { dayNumber, isoDay, readingAt, THREE_MONTHS, type Reading } from '@/Domain/newsMap/time';
import type { Story } from '@/Domain/newsMap/types';

/**
 * The stories the page holds. It opens with the few days the server sent, asks
 * for three months at once, and for everything older only when it is wanted: that
 * is most of a megabyte. Then it asks for the news of the last days every five minutes.
 */

export type LiveState = 'resting' | 'asking' | 'waiting' | 'none' | 'failed';

export interface Stories {
  stories: readonly Story[];
  reading: Reading;
  /** The first day whose news has arrived. */
  loadedFrom: number;
  /** News before `loadedFrom` was asked for and did not come. */
  failed: boolean;
  /** Asks for everything that has not arrived. */
  loadAll: () => void;
  live: { state: LiveState; fresh: number; ask: () => void };
}

const EVERY = 5 * 60_000;
/** Fresh news is asked for from this many days before the last reading: some posts are read late. */
const AGAIN_DAYS = 7;
/** How long "nothing new" stays on the button. */
const SAID_FOR = 3000;

type AskedBy = 'page' | 'clock' | 'hand';

/** The first day to ask for. A press asks again for all three months, so that a story an editor took off is gone; the clock only for the last days. */
export const firstDayAsked = (by: AskedBy, hasRecent: boolean, edge: number, readAt: string) =>
  by === 'clock' && hasRecent ? Math.max(edge, readingAt(readAt).days - AGAIN_DAYS) : edge;

const newestFirst = (a: Story, b: Story) => (a.toldAt === b.toldAt ? (a.link < b.link ? 1 : -1) : a.toldAt < b.toldAt ? 1 : -1);

interface Held {
  recent: readonly Story[];
  hasRecent: boolean;
  /** `null` until it arrives. */
  older: readonly Story[] | null;
  readAt: string;
}

export function useStories(initial: { stories: Story[]; readAt: string; from: string }): Stories {
  const [held, setHeld] = useState<Held>({ recent: initial.stories, hasRecent: false, older: null, readAt: initial.readAt });
  const [olderFailed, setOlderFailed] = useState(false);
  const [waiting, setWaiting] = useState<{ recent: Story[]; readAt: string; fresh: number } | null>(null);
  const [state, setState] = useState<LiveState>('resting');
  const askedAt = useRef(0);
  const olderAsked = useRef(false);
  const heldRef = useRef(held);
  heldRef.current = held;

  /** Where the recent news ends and the older news begins; fixed for this visit, so no story falls between the two. */
  const edge = useMemo(() => Math.max(0, readingAt(initial.readAt).days - THREE_MONTHS), [initial.readAt]);

  const apply = useCallback((answer: { recent: Story[]; readAt: string }) => {
    setHeld((before) => ({ ...before, recent: answer.recent, hasRecent: true, readAt: answer.readAt }));
    setWaiting(null);
  }, []);

  const askRecent = useCallback(async (by: AskedBy) => {
    askedAt.current = Date.now();
    if (by !== 'page') setState('asking');
    try {
      const { recent: before, hasRecent, readAt: readBefore } = heldRef.current;
      const from = firstDayAsked(by, hasRecent, edge, readBefore);
      const { stories: told, readAt } = await fetchStories({ from: isoDay(from) });
      const recent = hasRecent ? withFresh(before, told, from) : told;
      const known = new Set([...heldRef.current.recent, ...(heldRef.current.older ?? [])].flatMap((story) => story.steps.map((step) => step.link)));
      const fresh = recent.filter((story) => story.steps.some((step) => !known.has(step.link))).length;
      const answer = { recent, readAt: readAt ?? readBefore };
      // News that arrives by itself waits for the reader, so that nothing moves under a hand.
      if (by === 'clock' && fresh > 0) {
        setWaiting({ ...answer, fresh });
        setState('waiting');
        return;
      }
      apply(answer);
      setState(by === 'hand' && fresh === 0 ? 'none' : 'resting');
    } catch (error) {
      console.error('[news map] fresh news', error);
      setState('failed');
    }
  }, [apply, edge]);

  const loadOlder = useCallback(() => {
    if (olderAsked.current || edge === 0) return;
    olderAsked.current = true;
    setOlderFailed(false);
    fetchStories({ to: isoDay(edge - 1) })
      .then(({ stories: older }) => setHeld((before) => ({ ...before, older })))
      .catch((error: unknown) => {
        console.error('[news map] older news', error);
        olderAsked.current = false;
        setOlderFailed(true);
      });
  }, [edge]);

  useEffect(() => {
    void askRecent('page');
    const check = () => {
      if (!document.hidden && Date.now() - askedAt.current >= EVERY) void askRecent('clock');
    };
    const clock = window.setInterval(check, 20_000);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(clock);
      document.removeEventListener('visibilitychange', check);
    };
  }, [askRecent]);

  useEffect(() => {
    if (state !== 'none') return;
    const quiet = window.setTimeout(() => setState('resting'), SAID_FOR);
    return () => clearTimeout(quiet);
  }, [state]);

  const ask = useCallback(() => {
    if (waiting) {
      apply(waiting);
      setState('resting');
    } else if (state !== 'asking') void askRecent('hand');
  }, [apply, askRecent, state, waiting]);

  const stories = useMemo(() => withFresh(held.older ?? [], held.recent, edge).sort(newestFirst), [held.recent, held.older, edge]);
  const reading = useMemo(() => readingAt(held.readAt), [held.readAt]);
  const loadAll = useCallback(() => {
    if (!heldRef.current.hasRecent && Date.now() - askedAt.current > 1000) void askRecent('hand');
    loadOlder();
  }, [askRecent, loadOlder]);
  const loadedFrom = !held.hasRecent ? dayNumber(initial.from) : held.older || edge === 0 ? 0 : edge;
  return {
    stories,
    reading,
    loadedFrom,
    failed: olderFailed || (!held.hasRecent && state === 'failed'),
    loadAll,
    live: { state, fresh: waiting?.fresh ?? 0, ask },
  };
}
