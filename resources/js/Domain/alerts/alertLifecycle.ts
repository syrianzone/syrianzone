import type { AlertValidityWindow } from './types';
import { severityMeta } from './vocabulary';

const DEFAULT_LIFETIME_MS = 72 * 60 * 60 * 1000;

interface AlertTiming extends AlertValidityWindow {
  sent_at: string;
  lifecycle_status: string;
  validity_windows?: readonly AlertValidityWindow[];
}

export function alertWindowHasEnded(window: AlertValidityWindow, sentAt: number, now: number): boolean {
  const end = window.expires_at ? Date.parse(window.expires_at) : sentAt + DEFAULT_LIFETIME_MS;
  return now >= end;
}

export function alertWindowStart(window: AlertValidityWindow, sentAt: number): number {
  return Math.max(
    sentAt,
    window.effective_at ? Date.parse(window.effective_at) : sentAt,
    window.onset_at ? Date.parse(window.onset_at) : sentAt,
  );
}

/** Advance a known CAP warning according to time alone when the feed is unreachable. */
export function ageAlert<T extends AlertTiming>(alert: T, now: number, windows = alert.validity_windows): T {
  if (alert.lifecycle_status !== 'active' && alert.lifecycle_status !== 'upcoming') return alert;

  const sent = Date.parse(alert.sent_at);
  let status: string = 'expired';
  let severity: string | undefined;
  for (const window of windows?.length ? windows : [alert]) {
    if (alertWindowHasEnded(window, sent, now)) continue;

    const start = alertWindowStart(window, sent);
    const regionStatus = now >= start ? 'active' : 'upcoming';
    if (status === 'active' && regionStatus === 'upcoming') continue;
    if (status !== regionStatus) {
      status = regionStatus;
      severity = undefined;
    }
    if (window.severity && (severity === undefined || severityMeta(window.severity).rank > severityMeta(severity).rank)) {
      severity = window.severity;
    }
  }
  if (status === 'expired') {
    for (const window of alert.validity_windows ?? []) {
      if (window.severity && (severity === undefined || severityMeta(window.severity).rank > severityMeta(severity).rank)) {
        severity = window.severity;
      }
    }
  }
  if (status === alert.lifecycle_status && (severity === undefined || severity === alert.severity)) return alert;
  return { ...alert, lifecycle_status: status, ...(severity === undefined ? {} : { severity }) };
}
