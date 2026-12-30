import { useEffect } from 'react';

export const ALERT_REFRESH_MS = 60_000;

/** Keep the visible alert surface current and cancel reads when it changes or unmounts. */
export function useAlertRefresh(read: (signal: AbortSignal) => Promise<void>, initialDelay: number | null = 0) {
  useEffect(() => {
    let current: AbortController | null = null;
    const refresh = async () => {
      if (document.hidden || current) return;
      current = new AbortController();
      try {
        await read(current.signal);
      } finally {
        current = null;
      }
    };

    const firstRead = initialDelay === null ? undefined : window.setTimeout(refresh, initialDelay);
    const interval = window.setInterval(refresh, ALERT_REFRESH_MS);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.clearInterval(interval);
      window.clearTimeout(firstRead);
      document.removeEventListener('visibilitychange', refresh);
      current?.abort();
    };
  }, [read, initialDelay]);
}
