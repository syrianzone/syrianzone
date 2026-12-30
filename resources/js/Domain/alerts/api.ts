import { api, API_V1, type ApiEnvelope } from '@/Lib/api';
import type {
  ActiveAlertsPayload,
  AlertCounts,
  AlertFilterParams,
  AlertSyncStatus,
  AlertTimelineEntry,
  EmergencyAlertDetail,
  EmergencyAlertSummary,
} from './types';

export interface AlertsListMeta {
  total: number;
  counts: AlertCounts;
  sync: AlertSyncStatus;
}

export interface AlertDetailIncluded {
  timeline: AlertTimelineEntry[];
}

export interface AlertDetailMeta {
  sync: AlertSyncStatus;
}

export async function fetchActiveAlerts(signal?: AbortSignal): Promise<ActiveAlertsPayload> {
  const res = await api.get<ApiEnvelope<ActiveAlertsPayload>>(`${API_V1}/alerts/active`, { signal });
  return res.data;
}

export async function fetchAlerts(
  params?: AlertFilterParams,
  signal?: AbortSignal,
): Promise<{ alerts: EmergencyAlertSummary[]; meta: AlertsListMeta }> {
  const res = await api.get<ApiEnvelope<EmergencyAlertSummary[], undefined, AlertsListMeta>>(
    `${API_V1}/alerts`,
    { params: params ? { ...params } : undefined, signal },
  );
  return {
    alerts: res.data,
    meta: res.meta ?? {
      total: res.data.length,
      counts: { active: 0, upcoming: 0, expired: 0, cancelled: 0, archive: 0, total: res.data.length },
      sync: {
        source_key: 'climweb_syria',
        source_name: 'وزارة الطوارئ وإدارة الكوارث',
        portal_url: 'https://climweb.med.gov.sy/',
        feed_url: 'https://climweb.med.gov.sy/api/cap/rss.xml',
        status: 'uninitialized',
        last_attempted_at: null,
        last_succeeded_at: null,
        last_failed_at: null,
        consecutive_failures: 0,
        is_stale: false,
      },
    },
  };
}

export async function fetchAlertDetail(
  slug: string,
  signal?: AbortSignal,
): Promise<{ alert: EmergencyAlertDetail; timeline: AlertTimelineEntry[]; sync: AlertSyncStatus }> {
  const res = await api.get<ApiEnvelope<EmergencyAlertDetail, AlertDetailIncluded, AlertDetailMeta>>(
    `${API_V1}/alerts/${encodeURIComponent(slug)}`,
    { signal },
  );
  return {
    alert: res.data,
    timeline: res.included?.timeline ?? [],
    sync: res.meta!.sync,
  };
}
