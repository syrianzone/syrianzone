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
  page: number;
  per_page: number;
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
  if (!res.meta) throw new Error('Missing emergency alert directory metadata');
  return { alerts: res.data, meta: res.meta };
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
