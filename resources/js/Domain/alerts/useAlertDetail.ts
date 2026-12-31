import { useCallback, useMemo, useState } from 'react';
import { ageAlert } from './alertLifecycle';
import { fetchAlertDetail } from './api';
import { useAlertRefresh } from './useAlertRefresh';

type Detail = Awaited<ReturnType<typeof fetchAlertDetail>>;
type RefreshedDetail = Detail & { refreshFailed: boolean };

export function useAlertDetail(initial: Detail) {
  const slug = initial.alert.slug;
  const [current, setCurrent] = useState<RefreshedDetail | null>(null);
  const read = useCallback(async (signal: AbortSignal) => {
    try {
      const detail = await fetchAlertDetail(slug, signal);
      if (!signal.aborted) setCurrent({ ...detail, refreshFailed: false });
    } catch {
      if (signal.aborted) return;
      const now = Date.now();
      setCurrent((previous) => {
        const detail = previous?.alert.slug === slug ? previous : initial;
        const alert = ageAlert(detail.alert, now);
        return {
          ...detail,
          alert,
          refreshFailed: true,
          timeline: detail.timeline.map((version) => version.slug === slug
            ? { ...version, lifecycle_status: alert.lifecycle_status, severity: alert.severity }
            : version),
        };
      });
    }
  }, [slug, initial]);

  useAlertRefresh(read, null);
  return useMemo(
    () => (current?.alert.slug === slug ? current : { ...initial, refreshFailed: false }),
    [current, slug, initial],
  );
}
