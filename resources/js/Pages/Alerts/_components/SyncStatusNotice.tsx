import { AlertTriangle, CheckCircle2, Clock, ExternalLink, WifiOff } from 'lucide-react';
import type { AlertSyncStatus } from '@/Domain/alerts/types';
import { safeExternalUrl } from '@/Domain/alerts/vocabulary';
import { formatSyrianDateTime } from '@/Lib/syrian-date';

interface SyncStatusNoticeProps {
  sync: AlertSyncStatus;
  compact?: boolean;
}

/**
 * Calm, neutral upstream status strip aligned with `EmergencyAlertsBanner` and
 * `F3aliaEvents`. Keeps sync transparency honest without yellow/red alert boxes
 * that visually compete with real life-safety emergency alerts.
 */
export function SyncStatusNotice({ sync, compact = false }: SyncStatusNoticeProps) {
  const portalUrl = safeExternalUrl(sync.portal_url) ?? 'https://climweb.med.gov.sy/';
  const lastSuccessText = sync.last_succeeded_at
    ? formatSyrianDateTime(sync.last_succeeded_at)
    : null;

  const isOutage = sync.status === 'outage';
  const isDegraded = sync.status === 'degraded';
  const isUninitialized = sync.status === 'uninitialized';

  const statusHeading = isOutage
    ? 'تعذّر تحديث البيانات من المصدر الرسمي حالياً'
    : isDegraded
      ? 'قد يكون التحديث متأخراً'
      : isUninitialized
        ? sync.source_name
        : sync.source_name;

  const statusDetail = isOutage || isDegraded
    ? 'تأخّر التحديث لا يعني خلوّ المناطق من المخاطر'
    : isUninitialized
      ? 'لم تُجلب البيانات بعد'
      : null;

  const icon = isOutage ? (
    <WifiOff className="h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
  ) : isDegraded ? (
    <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-warning" aria-hidden="true" />
  ) : isUninitialized ? (
    <Clock className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
  ) : (
    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
  );

  return (
    <div
      role={isOutage || isDegraded ? 'status' : undefined}
      dir="rtl"
      className={
        compact
          ? 'flex flex-col gap-1.5 text-xs text-muted-foreground sm:flex-wrap sm:flex-row sm:items-center sm:justify-between sm:gap-3'
          : 'flex flex-col gap-1.5 rounded-lg border border-border/60 bg-muted/20 px-3.5 py-2.5 text-xs text-muted-foreground sm:flex-wrap sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:py-2'
      }
    >
      {/* Mobile top row: icon + status title on right, official portal link on left */}
      <div className="flex items-center justify-between gap-2 sm:min-w-0 sm:flex-1 sm:justify-start">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          <span className="inline-flex items-center gap-1.5">
            {icon}
            <strong className="font-semibold text-foreground">{statusHeading}</strong>
          </span>

          {lastSuccessText && (
            <>
              <span aria-hidden="true" className="hidden text-border sm:inline">·</span>
              <span className="hidden whitespace-nowrap sm:inline">
                آخر تحديث: <span className="tabular-nums text-foreground">{lastSuccessText}</span>
              </span>
            </>
          )}

          {statusDetail && (
            <>
              <span aria-hidden="true" className="hidden text-border lg:inline">·</span>
              <span className="hidden lg:inline">{statusDetail}</span>
            </>
          )}
        </div>

        <a
          href={portalUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex shrink-0 items-center gap-1 font-semibold whitespace-nowrap text-primary hover:underline underline-offset-4 sm:hidden"
        >
          <span>الموقع الرسمي</span>
          <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
        </a>
      </div>

      {/* Mobile secondary line (timestamp + honest caveat) */}
      {(lastSuccessText || statusDetail) && (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] leading-relaxed text-muted-foreground sm:order-last sm:w-full lg:hidden">
          {lastSuccessText && (
            <span className="sm:hidden">
              آخر تحديث: <span className="tabular-nums text-foreground">{lastSuccessText}</span>
            </span>
          )}
          {lastSuccessText && statusDetail && <span aria-hidden="true" className="text-border">·</span>}
          {statusDetail && <span>{statusDetail}</span>}
        </div>
      )}

      {/* Desktop end-side portal link */}
      <a
        href={portalUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="hidden shrink-0 items-center gap-1 font-semibold whitespace-nowrap text-primary hover:underline underline-offset-4 sm:inline-flex"
      >
        <span>الموقع الرسمي</span>
        <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
      </a>
    </div>
  );
}
