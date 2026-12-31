import { useCallback, useMemo, useState } from 'react';
import { ageAlert } from './alertLifecycle';
import { fetchAlerts, type AlertsListMeta } from './api';
import type { AlertFilterParams, EmergencyAlertSummary } from './types';
import { useAlertRefresh } from './useAlertRefresh';
import { isCurrentLifecycle } from './vocabulary';

interface DirectoryPage {
  alerts: EmergencyAlertSummary[];
  meta: AlertsListMeta;
}

export function useAlertDirectory(query: AlertFilterParams, initial: DirectoryPage) {
  const [initialQuery] = useState(query);
  const [result, setResult] = useState({ query, ...initial, pages: 1, attempt: 0, failedAt: null as number | null });
  const [target, setTarget] = useState({ query, pages: 1, attempt: 0 });
  const pages = target.query === query ? target.pages : 1;
  const attempt = target.attempt;
  const read = useCallback(async (signal: AbortSignal) => {
    try {
      const first = await fetchAlerts(query, signal);
      const last = Math.min(pages, Math.ceil(first.meta.total / first.meta.per_page));
      const results = new Map(first.alerts.map((alert) => [alert.slug, alert]));

      for (let page = 2; page <= last; page++) {
        const next = await fetchAlerts({ ...query, page }, signal);
        for (const alert of next.alerts) results.set(alert.slug, alert);
      }
      if (signal.aborted) return;

      setResult({ query, alerts: Array.from(results.values()), meta: first.meta, pages, attempt, failedAt: null });
    } catch {
      if (signal.aborted) return;
      const now = Date.now();
      setResult((previous) => ({
        query,
        alerts: previous.query === query ? previous.alerts : [],
        meta: previous.meta,
        pages: previous.query === query ? previous.pages : 0,
        attempt,
        failedAt: now,
      }));
    }
  }, [query, pages, attempt]);

  useAlertRefresh(read, query === initialQuery && attempt === 0 ? null : pages === 1 ? 250 : 0);
  const changingFilters = result.query !== query;
  const alerts = useMemo(() => {
    if (changingFilters) return [];
    const failedAt = result.failedAt;
    if (failedAt === null) return result.alerts;

    const severities = query.severities?.length ? query.severities : query.severity ? [query.severity] : [];
    const statuses = query.statuses?.length ? query.statuses : query.status ? [query.status] : [];
    return result.alerts.map((alert) => ageAlert(alert, failedAt)).filter((alert) => {
      const current = isCurrentLifecycle(alert.lifecycle_status);
      return (severities.length === 0 || severities.includes(alert.severity))
        && (statuses.length === 0 || statuses.includes(alert.lifecycle_status))
        && (query.scope === 'active' ? current : query.scope !== 'archive' || !current);
    });
  }, [changingFilters, query, result.alerts, result.failedAt]);
  const loading = changingFilters || result.attempt !== attempt;
  const remaining = changingFilters ? 0 : Math.max(result.meta.total - result.alerts.length, 0);
  const showMore = () => setTarget({ query, pages: Math.max(result.pages + 1, pages), attempt: attempt + 1 });
  const retry = () => setTarget({ query, pages, attempt: attempt + 1 });

  return {
    alerts,
    meta: result.meta,
    loading,
    failed: !loading && result.failedAt !== null,
    remaining,
    showMore,
    retry,
  };
}
