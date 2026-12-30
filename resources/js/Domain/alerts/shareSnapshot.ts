import { ageAlert, alertWindowHasEnded } from './alertLifecycle';
import type { EmergencyAlertDetail } from './types';
import { isCurrentLifecycle } from './vocabulary';

/** A historical card retains the full official geography. A current card shows the regions still in effect or upcoming. */
export function alertShareSnapshot(alert: EmergencyAlertDetail, now: number): EmergencyAlertDetail {
  const snapshot = ageAlert(alert, now);
  const windows = snapshot.validity_windows;
  if (!isCurrentLifecycle(snapshot.lifecycle_status) || !windows?.length) return snapshot;

  const sentAt = Date.parse(snapshot.sent_at);
  const endedRegions = new Set<number>();
  windows.forEach((window, index) => {
    if (alertWindowHasEnded(window, sentAt, now)) endedRegions.add(index);
  });
  if (endedRegions.size === 0) return snapshot;

  const infoBlocks = snapshot.info_blocks ?? [];
  const hasAlignedBlocks = infoBlocks.length === windows.length;
  const remaining = hasAlignedBlocks ? infoBlocks.filter((_, index) => !endedRegions.has(index)) : [];
  const areaNames = remaining.flatMap((region) => region.area_summary ? [region.area_summary] : []);
  const geometry = snapshot.geojson;
  return {
    ...snapshot,
    ...(hasAlignedBlocks ? {
      area_summary: areaNames.length ? [...new Set(areaNames)].join('، ') : null,
      governorates: [...new Set(remaining.flatMap((region) => region.governorates))],
      is_nationwide: remaining.some((region) => region.is_nationwide),
    } : {}),
    geojson: geometry && {
      ...geometry,
      features: geometry.features.filter((feature) => !endedRegions.has(feature.properties?.info_index)),
    },
    // The published centroid also included ended regions.
    centroid_lat: null,
    centroid_lng: null,
  };
}
