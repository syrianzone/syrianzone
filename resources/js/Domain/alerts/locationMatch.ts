import { GOVERNORATES } from '@/Domain/geography/governorates';
import {
  isDeviceLocation,
  usesCustomCoordinates,
  type LocationPreference,
} from '@/Domain/location/preference';
import type { ActiveBannerAlert } from './types';
import { severityMeta } from './vocabulary';

/** Distance threshold (~80 km in squared degrees) for mapping GPS/IP coords to a Syrian governorate. */
const NEAREST_GOV_MAX_DEG_SQ = 0.75 * 0.75;

function nearestGovernorateId(lat: number, lon: number): string | null {
  let bestId: string | null = null;
  let bestDistSq = Infinity;

  for (const gov of GOVERNORATES) {
    const dLat = lat - gov.lat;
    const dLon = lon - gov.lng;
    const distSq = dLat * dLat + dLon * dLon;
    if (distSq < bestDistSq) {
      bestDistSq = distSq;
      bestId = gov.id;
    }
  }

  return bestDistSq <= NEAREST_GOV_MAX_DEG_SQ ? bestId : null;
}

function resolveUserCoordinates(location: LocationPreference): { lat: number; lon: number } | null {
  if (isDeviceLocation(location) && location.geo) {
    return { lat: location.geo.lat, lon: location.geo.lon };
  }
  if (usesCustomCoordinates(location)) {
    const lat = Number(location.customLat);
    const lon = Number(location.customLon);
    if (Number.isFinite(lat) && Number.isFinite(lon) && location.customLat.trim() !== '' && location.customLon.trim() !== '') {
      return { lat, lon };
    }
  }
  return null;
}

/**
 * Returns how strongly an alert matches the visitor's location:
 * - `2`: Directly targets the user's governorate / coordinates (localized).
 * - `1`: Nationwide alert while the user is in Syria.
 * - `0`: Outside the user's location (or visitor is outside Syria).
 */
export function alertLocationMatchRank(
  alert: ActiveBannerAlert,
  location: LocationPreference,
): 0 | 1 | 2 {
  const coords = resolveUserCoordinates(location);

  if (coords) {
    const insideBbox =
      alert.bbox !== null &&
      alert.bbox.length === 4 &&
      coords.lon >= alert.bbox[0] &&
      coords.lon <= alert.bbox[2] &&
      coords.lat >= alert.bbox[1] &&
      coords.lat <= alert.bbox[3];

    if (insideBbox) {
      return alert.is_nationwide ? 1 : 2;
    }

    const nearestGov = nearestGovernorateId(coords.lat, coords.lon);
    if (nearestGov) {
      if (!alert.is_nationwide && alert.governorates.includes(nearestGov)) return 2;
      if (alert.is_nationwide) return 1;
    }
    // User is outside Syria (e.g. diaspora IP): do not elevate red domestic alerts to the top bar.
    return 0;
  }

  if (!alert.is_nationwide && location.city && alert.governorates.includes(location.city)) {
    return 2;
  }
  if (alert.is_nationwide) return 1;

  return 0;
}

/**
 * Checks whether an official alert affects the visitor's configured location
 * (selected governorate, or GPS/IP/custom coordinates).
 */
export function alertMatchesUserLocation(
  alert: ActiveBannerAlert,
  location: LocationPreference,
): boolean {
  return alertLocationMatchRank(alert, location) > 0;
}

/**
 * Partitions homepage alerts into two surfaces:
 * - `urgentTop`: ONLY red (`Extreme`) alerts affecting the user's location.
 * - `ticker`: all other active/upcoming alerts, prioritized by highest severity
 *   first, then user location match (specific governorate > nationwide > other),
 *   then active over upcoming, then newest first.
 */
export function partitionHomeAlerts(
  alerts: readonly ActiveBannerAlert[],
  location: LocationPreference,
): {
  urgentTop: ActiveBannerAlert[];
  ticker: ActiveBannerAlert[];
} {
  const urgentTop: ActiveBannerAlert[] = [];
  const ticker: ActiveBannerAlert[] = [];

  for (const alert of alerts) {
    const isLocal = alertMatchesUserLocation(alert, location);
    if (alert.severity === 'Extreme' && isLocal) {
      urgentTop.push(alert);
    } else {
      ticker.push(alert);
    }
  }

  const comparePriority = (a: ActiveBannerAlert, b: ActiveBannerAlert): number => {
    const severityDiff = severityMeta(b.severity).rank - severityMeta(a.severity).rank;
    if (severityDiff !== 0) return severityDiff;

    const locationDiff = alertLocationMatchRank(b, location) - alertLocationMatchRank(a, location);
    if (locationDiff !== 0) return locationDiff;

    const aActive = a.lifecycle_status === 'active' ? 0 : 1;
    const bActive = b.lifecycle_status === 'active' ? 0 : 1;
    if (aActive !== bActive) return aActive - bActive;

    return Date.parse(b.sent_at) - Date.parse(a.sent_at);
  };

  urgentTop.sort(comparePriority);
  ticker.sort(comparePriority);

  return { urgentTop, ticker };
}
