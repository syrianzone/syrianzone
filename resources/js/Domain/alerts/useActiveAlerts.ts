import { useEffect, useState } from 'react';
import { fetchActiveAlerts } from './api';
import type { ActiveAlertsPayload } from './types';

const REFRESH_INTERVAL_MS = 60_000;

/** Refresh live warnings while the homepage is visible. */
export function useActiveAlerts(enabled: boolean) {
  const [payload, setPayload] = useState<ActiveAlertsPayload | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let currentRequest: AbortController | null = null;

    const refresh = async () => {
      if (document.hidden || currentRequest !== null) return;
      const controller = new AbortController();
      currentRequest = controller;
      try {
        const payload = await fetchActiveAlerts(controller.signal);
        if (!controller.signal.aborted) setPayload(payload);
      } catch {
        if (!controller.signal.aborted) setPayload(null);
      } finally {
        currentRequest = null;
      }
    };
    const onVisibilityChange = () => void refresh();
    const timer = window.setInterval(onVisibilityChange, REFRESH_INTERVAL_MS);
    document.addEventListener('visibilitychange', onVisibilityChange);
    void refresh();
    return () => {
      currentRequest?.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [enabled]);

  return payload;
}
