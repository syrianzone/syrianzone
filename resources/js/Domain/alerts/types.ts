import type { FeatureCollection } from 'geojson';

export type AlertSeverity = 'Extreme' | 'Severe' | 'Moderate' | 'Minor' | 'Unknown';

export type AlertUrgency = 'Immediate' | 'Expected' | 'Future' | 'Past' | 'Unknown';

export type AlertCertainty = 'Observed' | 'Likely' | 'Possible' | 'Unlikely' | 'Unknown';

export type AlertMsgType = 'Alert' | 'Update' | 'Cancel';

export type AlertLifecycleStatus = 'active' | 'upcoming' | 'expired' | 'cancelled' | 'superseded';

export type AlertCategory =
  | 'Geo'
  | 'Met'
  | 'Safety'
  | 'Security'
  | 'Rescue'
  | 'Fire'
  | 'Health'
  | 'Env'
  | 'Transport'
  | 'Infra'
  | 'CBRNE'
  | 'Other';

export type AlertSyncHealth = 'healthy' | 'degraded' | 'outage' | 'uninitialized';

export interface AlertSyncStatus {
  source_key: string;
  source_name: string;
  portal_url: string;
  feed_url: string;
  status: AlertSyncHealth;
  last_attempted_at: string | null;
  last_succeeded_at: string | null;
  last_failed_at: string | null;
  consecutive_failures: number;
  is_stale: boolean;
}

export interface AlertAreaCircle {
  lat: number;
  lng: number;
  radius_km: number;
}

export interface AlertAreaGeocode {
  name: string;
  value: string;
}

export interface AlertAreaItem {
  desc: string;
  polygon_count: number;
  circles: AlertAreaCircle[];
  geocodes: AlertAreaGeocode[];
}

export interface AlertValidityWindow {
  effective_at: string | null;
  onset_at: string | null;
  expires_at: string | null;
  severity?: string;
}

export interface ActiveBannerAlert {
  slug: string;
  identifier: string;
  headline: string;
  event: string;
  category: AlertCategory | string;
  severity: AlertSeverity | string;
  urgency: AlertUrgency | string;
  certainty: AlertCertainty | string;
  msg_type: AlertMsgType | string;
  lifecycle_status: AlertLifecycleStatus | string;
  sender_name: string;
  area_summary: string | null;
  governorates: string[];
  is_nationwide: boolean;
  bbox: [number, number, number, number] | null;
  sent_at: string;
  effective_at: string | null;
  onset_at: string | null;
  expires_at: string | null;
  instruction_excerpt: string | null;
  zones?: AlertBannerZone[];
}

type AlertBannerZone = Pick<ActiveBannerAlert,
  'headline' | 'severity' | 'area_summary' | 'governorates' | 'is_nationwide' |
  'bbox' | 'effective_at' | 'onset_at' | 'expires_at' | 'instruction_excerpt'
>;

export interface ActiveAlertsPayload {
  active_count: number;
  upcoming_count: number;
  total_current: number;
  highest_severity: AlertSeverity | string | null;
  alerts: ActiveBannerAlert[];
  sync: AlertSyncStatus;
}

export interface EmergencyAlertSummary {
  slug: string;
  identifier: string;
  chain_key: string;
  is_latest_in_chain: boolean;
  version_count: number;
  msg_type: AlertMsgType | string;
  lifecycle_status: AlertLifecycleStatus | string;
  category: AlertCategory | string;
  categories: string[];
  event: string;
  event_code: string | null;
  severity: AlertSeverity | string;
  urgency: AlertUrgency | string;
  certainty: AlertCertainty | string;
  headline: string;
  description: string | null;
  instruction: string | null;
  audience: string | null;
  sender_name: string;
  area_summary: string | null;
  governorates: string[];
  is_nationwide: boolean;
  centroid_lat: number | null;
  centroid_lng: number | null;
  bbox: [number, number, number, number] | null;
  geojson: FeatureCollection | null;
  source_web_url: string | null;
  source_xml_url: string | null;
  sent_at: string;
  effective_at: string | null;
  onset_at: string | null;
  expires_at: string | null;
  validity_windows?: AlertValidityWindow[];
}

export interface EmergencyAlertDetail extends EmergencyAlertSummary {
  sender: string;
  contact: string | null;
  response_types: string[];
  areas: AlertAreaItem[];
  info_blocks: Array<Pick<EmergencyAlertSummary,
    'headline' | 'event' | 'severity' | 'urgency' | 'certainty' | 'description' | 'instruction' |
    'audience' | 'area_summary' | 'governorates' | 'is_nationwide' | 'effective_at' | 'onset_at' | 'expires_at'
  >>;
  latest_version_slug: string | null;
  cancelled_by_slug: string | null;
}

export interface AlertTimelineEntry {
  slug: string;
  identifier: string;
  msg_type: AlertMsgType | string;
  lifecycle_status: AlertLifecycleStatus | string;
  severity: AlertSeverity | string;
  urgency: AlertUrgency | string;
  headline: string;
  area_summary: string | null;
  sent_at: string;
  expires_at: string | null;
  is_current_view: boolean;
  is_latest: boolean;
}

export interface AlertCounts {
  active: number;
  upcoming: number;
  expired: number;
  cancelled: number;
  archive: number;
  total: number;
}

export interface AlertGovernorateOption {
  id: string;
  name_ar: string;
}

export interface AlertFilterParams {
  scope?: 'active' | 'archive' | 'all';
  severity?: string;
  category?: string;
  governorate?: string;
  status?: string;
  from?: string;
  to?: string;
  q?: string;
  include_superseded?: boolean;
  severities?: string[];
  categories?: string[];
  governorates?: string[];
  statuses?: string[];
  page?: number;
  per_page?: number;
}
