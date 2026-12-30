import { locateAlertPoint, type AlertBoundaries } from './locationBoundaries';
import {
  isDeviceLocation,
  usesCustomCoordinates,
  type LocationPreference,
} from '@/Domain/location/preference';
import type { ActiveBannerAlert } from './types';
import { ageAlert } from './alertLifecycle';
import { isCurrentLifecycle, severityMeta } from './vocabulary';

export function resolveUserCoordinates(location: LocationPreference): { lat: number; lon: number } | null {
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
type AlertPlace = ReturnType<typeof resolveAlertPlace>;

function resolveAlertPlace(location: LocationPreference, boundaries?: AlertBoundaries) {
  const coords = resolveUserCoordinates(location);
  if (!coords) {
    const city = location.mode === 'city' && !usesCustomCoordinates(location) ? location.city : null;
    return { coords, inSyria: Boolean(city), governorate: city };
  }
  const resolved = boundaries ? locateAlertPoint([coords.lon, coords.lat], boundaries) : null;
  return { coords, inSyria: resolved?.inSyria ?? false, governorate: resolved?.governorate ?? null };
}

function matchRank(alert: ActiveBannerAlert, place: AlertPlace): 0 | 1 | 2 {
  if (!place.inSyria) return 0;
  if (alert.is_nationwide) return 1;
  if (place.governorate && alert.governorates.includes(place.governorate)) return 2;

  const { coords } = place;
  const { bbox } = alert;
  if (coords && bbox && alert.governorates.length === 0) {
    const [west, south, east, north] = bbox;
    if (coords.lon >= west && coords.lon <= east && coords.lat >= south && coords.lat <= north) return 2;
  }
  return 0;
}

export function alertMatchesUserLocation(
  alert: ActiveBannerAlert,
  location: LocationPreference,
  boundaries?: AlertBoundaries,
): boolean {
  return matchRank(alert, resolveAlertPlace(location, boundaries)) > 0;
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
  boundaries?: AlertBoundaries,
): {
  urgentTop: ActiveBannerAlert[];
  ticker: ActiveBannerAlert[];
} {
  const place = resolveAlertPlace(location, boundaries);
  const now = Date.now();
  const urgentTop: ActiveBannerAlert[] = [];
  const ticker: ActiveBannerAlert[] = [];

  for (const alert of alerts) {
    const zones = alert.zones?.length
      ? alert.zones.map((zone) => ageAlert({ ...alert, ...zone }, now))
        .filter((zone) => isCurrentLifecycle(zone.lifecycle_status))
      : [alert];
    const localExtreme = zones.find((zone) => zone.severity === 'Extreme' && matchRank(zone, place) > 0);
    if (localExtreme) {
      urgentTop.push(localExtreme);
    } else if (zones.length > 0) {
      const highest = zones.reduce((best, zone) => (
        severityMeta(zone.severity).rank > severityMeta(best.severity).rank ? zone : best
      ));
      ticker.push({ ...alert, severity: highest.severity });
    }
  }

  const comparePriority = (a: ActiveBannerAlert, b: ActiveBannerAlert): number => {
    const severityDiff = severityMeta(b.severity).rank - severityMeta(a.severity).rank;
    if (severityDiff !== 0) return severityDiff;

    const locationDiff = matchRank(b, place) - matchRank(a, place);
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
