import { useCallback, useState } from 'react';
import { ageAlert } from './alertLifecycle';
import { fetchActiveAlerts } from './api';
import type { ActiveAlertsPayload } from './types';
import { ALERT_REFRESH_MS, useAlertRefresh } from './useAlertRefresh';
import { isCurrentLifecycle, severityMeta } from './vocabulary';

const MAX_FALLBACK_AGE_MS = 2 * ALERT_REFRESH_MS;

/** Keep confirmed warnings briefly during a connection failure without showing expired warnings. */
export function useActiveAlerts(enabled: boolean) {
  const [snapshot, setSnapshot] = useState<{ payload: ActiveAlertsPayload; receivedAt: number } | null>(null);
  const read = useCallback(async (signal: AbortSignal) => {
    if (!enabled) return;
    try {
      const payload = await fetchActiveAlerts(signal);
      if (!signal.aborted) setSnapshot({ payload, receivedAt: Date.now() });
    } catch {
      if (signal.aborted) return;
      const now = Date.now();
      setSnapshot((previous) => {
        if (!previous || now - previous.receivedAt >= MAX_FALLBACK_AGE_MS) return null;
        const alerts = previous.payload.alerts.map((alert) => ageAlert(alert, now, alert.zones))
          .filter((alert) => isCurrentLifecycle(alert.lifecycle_status));
        const active = alerts.filter((alert) => alert.lifecycle_status === 'active').length;
        const mostSevere = alerts.reduce<string | null>((best, alert) => (
          best === null || severityMeta(alert.severity).rank > severityMeta(best).rank ? alert.severity : best
        ), null);
        return {
          receivedAt: previous.receivedAt,
          payload: {
            ...previous.payload,
            active_count: active,
            upcoming_count: alerts.length - active,
            total_current: alerts.length,
            highest_severity: mostSevere,
            alerts,
          },
        };
      });
    }
  }, [enabled]);
  useAlertRefresh(read);
  return enabled ? snapshot?.payload ?? null : null;
}
