import { useEffect, useState } from 'react';
import type { LocationPreference } from '@/Domain/location/preference';
import { loadAlertBoundaries, type AlertBoundaries } from './locationBoundaries';
import { resolveUserCoordinates } from './locationMatch';
import { ALERT_REFRESH_MS } from './useAlertRefresh';

export function useHomeAlertLocation(location: LocationPreference, hasAlerts: boolean) {
  const needsBoundaries = hasAlerts && resolveUserCoordinates(location) !== null;
  const [boundaries, setBoundaries] = useState<AlertBoundaries>();
  useEffect(() => {
    if (!needsBoundaries || boundaries) return;
    let mounted = true;
    let retry: number | undefined;
    const load = async (delay: number) => {
      try {
        const value = await loadAlertBoundaries();
        if (mounted) setBoundaries(value);
      } catch {
        if (mounted) {
          retry = window.setTimeout(() => void load(Math.min(delay * 2, ALERT_REFRESH_MS)), delay);
        }
      }
    };
    void load(5_000);
    return () => {
      mounted = false;
      window.clearTimeout(retry);
    };
  }, [needsBoundaries, boundaries]);
  return boundaries;
}
