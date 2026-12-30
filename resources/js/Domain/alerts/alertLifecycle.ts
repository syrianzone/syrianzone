const DEFAULT_LIFETIME_MS = 72 * 60 * 60 * 1000;

interface AlertTiming {
  sent_at: string;
  effective_at: string | null;
  onset_at: string | null;
  expires_at: string | null;
  lifecycle_status: string;
}

/** Advance a known CAP warning according to time alone when the feed is unreachable. */
export function ageAlert<T extends AlertTiming>(alert: T, now: number): T {
  if (alert.lifecycle_status !== 'active' && alert.lifecycle_status !== 'upcoming') return alert;

  const sent = Date.parse(alert.sent_at);
  const ends = alert.expires_at ? Date.parse(alert.expires_at) : sent + DEFAULT_LIFETIME_MS;
  const starts = Math.max(sent, ...[alert.onset_at, alert.effective_at]
    .filter((time): time is string => time !== null).map((time) => Date.parse(time)));
  const status = now >= ends ? 'expired' : now < starts ? 'upcoming' : 'active';
  return status === alert.lifecycle_status ? alert : { ...alert, lifecycle_status: status };
}
