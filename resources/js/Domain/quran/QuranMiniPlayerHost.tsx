import React, { Suspense } from 'react';
import { useIsQuranPlayerActive } from '@/Domain/quran/usageStore';

const loadPlayer = () => import('@/Domain/quran/QuranMiniPlayer');

/**
 * React.lazy remembers a failed import for good, so each attempt gets a fresh
 * lazy component: a dropped connection while the chunk loads is retried, not
 * fatal for the rest of the visit.
 */
function makeLazyPlayer() {
  return React.lazy(loadPlayer);
}

/** Retry delays after a failed load (ms); the last one repeats. */
const RETRY_DELAYS = [2_000, 5_000, 15_000, 30_000];

interface BoundaryProps {
  children: React.ReactNode;
  onError: () => void;
}

/**
 * Keeps a failure in the player (its chunk not loading on a weak connection,
 * or a render error) inside the player. The host renders beside the whole
 * Inertia app, outside any page's boundary, so without this an error here
 * would unmount the site.
 */
class PlayerBoundary extends React.Component<BoundaryProps, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    // Reported the way React reports recoverable errors; the page carries on.
    if (typeof window !== 'undefined' && typeof window.reportError === 'function') window.reportError(error);
    this.props.onError();
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/**
 * Mounts the floating Quran mini player once the shared player has playback
 * to show (radio, reader or Board widget), loading its chunk only then.
 *
 * It is rendered by `AppRoot`, above the Inertia page, not by a layout: every
 * page renders its own `MainLayout`, so anything mounted there is torn down
 * and rebuilt on each visit. Up here the window survives navigation — no
 * replayed entrance, no lost expanded state, no drag or snap cut short.
 *
 * The spacer gives the end of the page room for the phone bar docked over
 * it: it is as tall as `--sz-mini-player-inset`, which the player sets only
 * while docked (0 otherwise). It renders on the server too, so hydration sees
 * the same tree; the player itself is idle on the server and on the first
 * client render, so nothing else renders there.
 */
export default function QuranMiniPlayerHost() {
  const active = useIsQuranPlayerActive();
  const [attempt, setAttempt] = React.useState(0);
  const [failures, setFailures] = React.useState(0);
  const [waiting, setWaiting] = React.useState(false);
  const Player = React.useMemo(() => makeLazyPlayer(), [attempt]); // eslint-disable-line react-hooks/exhaustive-deps

  // After a failure, try again after a backoff, or as soon as the connection
  // comes back; only while there is still playback to show.
  React.useEffect(() => {
    if (!waiting || !active) return;
    const retry = () => {
      setWaiting(false);
      setAttempt((n) => n + 1);
    };
    const delay = RETRY_DELAYS[Math.min(failures - 1, RETRY_DELAYS.length - 1)];
    const timer = window.setTimeout(retry, delay);
    window.addEventListener('online', retry);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('online', retry);
    };
  }, [waiting, active, failures]);

  const onError = React.useCallback(() => {
    setFailures((n) => n + 1);
    setWaiting(true);
  }, []);

  return (
    <>
      <div className="sz-mini-player-spacer" aria-hidden="true" />
      {active && !waiting && (
        <PlayerBoundary key={attempt} onError={onError}>
          <Suspense fallback={null}>
            <Player />
          </Suspense>
        </PlayerBoundary>
      )}
    </>
  );
}
