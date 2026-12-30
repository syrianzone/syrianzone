import { useEffect, useState } from 'react';
import type { LocationPreference } from '@/Domain/location/preference';
import { loadAlertBoundaries, type AlertBoundaries } from './locationBoundaries';
import { resolveUserCoordinates } from './locationMatch';

export function useHomeAlertLocation(location: LocationPreference, hasAlerts: boolean) {
  const needsBoundaries = hasAlerts && resolveUserCoordinates(location) !== null;
  const [boundaries, setBoundaries] = useState<AlertBoundaries>();
  useEffect(() => {
    if (!needsBoundaries || boundaries) return;
    let mounted = true;
    void loadAlertBoundaries().then((value) => {
      if (mounted) setBoundaries(value);
    }).catch(() => {
      // Keep GPS warnings in the ticker until the official boundaries are available.
    });
    return () => { mounted = false; };
  }, [needsBoundaries, boundaries]);
  return boundaries;
}
