import { Link } from '@inertiajs/react';
import { AlertTriangle, ShieldAlert } from 'lucide-react';
import type { ActiveBannerAlert } from '@/Domain/alerts/types';
import { lifecycleMeta, severityMeta } from '@/Domain/alerts/vocabulary';
import { formatGregorianSyrianShort } from '@/Lib/syrian-date';
import { cn } from '@/Lib/utils';

interface EmergencyAlertsBannerProps {
  alerts: readonly ActiveBannerAlert[];
  /**
   * - `urgent`: Top-of-page strip reserved exclusively for red (`Extreme`) alerts
   *   affecting the visitor's own governorate/location.
   * - `compact`: Single-alert strip aligned with `F3aliaEvents`, showing the
   *   highest-priority alert (severity first, then user's location).
   */
  variant: 'urgent' | 'compact';
  /** Optional local place label shown in the urgent top strip. */
  localLabel?: string | null;
}

/**
 * Semantic foreground colour for each CAP severity on `--background` / `--muted`.
 * Always uses `--warning` / `--info` / `--destructive` (never `*-foreground`,
 * which is the ink for solid badges and disappears on dark/light page grounds).
 */
function severityAccentClass(severity: string): string {
  switch (severity) {
    case 'Extreme':
    case 'Severe':
      return 'text-destructive';
    case 'Moderate':
      return 'text-warning';
    case 'Minor':
      return 'text-info';
    default:
      return 'text-primary';
  }
}

/**
 * Clean, single-priority homepage emergency alert strip aligned with `F3aliaEvents`.
 * Renders the top-priority alert (already ranked by severity and user location)
 * without a switcher, linking «الإنذار المبكر» to `/alerts` and «التفاصيل» to the alert.
 * When the feed is unavailable with no cached alerts, renders a calm neutral status strip.
 */
export default function EmergencyAlertsBanner({
  alerts,
  variant,
  localLabel,
}: EmergencyAlertsBannerProps) {
  const current = alerts[0];
  if (!current) return null;

  const isUrgent = variant === 'urgent';
  const sev = severityMeta(current.severity);
  const accentClass = isUrgent ? 'text-destructive' : severityAccentClass(current.severity);
  const statusLabel = current.lifecycle_status === 'upcoming' ? lifecycleMeta('upcoming').label : null;

  return (
    <aside
      aria-label={isUrgent ? 'تحذير بالغ الخطورة قد يشمل منطقتك' : 'الإنذار المبكر'}
      dir="rtl"
      className={cn(
        'flex flex-col gap-1.5 rounded-lg border px-3.5 py-2.5 text-xs transition-colors sm:flex-row sm:items-center sm:justify-between sm:gap-x-3 sm:py-2',
        isUrgent
          ? 'mb-4 border-destructive/45 bg-destructive/10'
          : 'border-border/60 bg-muted/20',
      )}
    >
      {/* Mobile header row (section + severity on right, action on left); flattens inline on sm+ */}
      <div className="flex items-center justify-between gap-2 sm:min-w-0 sm:flex-1 sm:justify-start sm:overflow-hidden">
        <div className="flex min-w-0 items-center gap-1.5 sm:shrink-0">
          {isUrgent ? (
            <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-destructive" aria-hidden="true" />
          ) : (
            <AlertTriangle className={cn('h-3.5 w-3.5 shrink-0', accentClass)} aria-hidden="true" />
          )}

          <Link
            href="/alerts"
            className="shrink-0 font-semibold whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground"
          >
            الإنذار المبكر
          </Link>

          <span aria-hidden="true" className="shrink-0 text-border">·</span>

          <span className={cn('shrink-0 font-semibold whitespace-nowrap', accentClass)}>
            {isUrgent && localLabel ? `${sev.label} (${localLabel})` : sev.shortLabel}
          </span>

          {statusLabel && (
            <>
              <span aria-hidden="true" className="hidden shrink-0 text-border sm:inline">·</span>
              <span className="hidden shrink-0 text-muted-foreground sm:inline">
                {statusLabel}
              </span>
            </>
          )}
        </div>

        {/* Mobile-only top-left action link so the headline below gets 100% width */}
        <Link
          href={`/alerts/${current.slug}`}
          className={cn(
            'shrink-0 font-semibold whitespace-nowrap hover:underline underline-offset-4 sm:hidden',
            isUrgent ? 'text-destructive' : 'text-primary',
          )}
        >
          {isUrgent ? 'تعليمات السلامة' : 'التفاصيل'}
        </Link>

        {/* Desktop inline headline + expiry */}
        <span aria-hidden="true" className="hidden shrink-0 text-border sm:inline">·</span>

        <Link
          href={`/alerts/${current.slug}`}
          className="hidden min-w-0 truncate font-medium text-foreground transition-colors hover:text-primary hover:underline underline-offset-4 focus-visible:outline-none focus-visible:underline sm:inline"
        >
          {current.headline}
        </Link>

        {current.expires_at && (
          <>
            <span aria-hidden="true" className="hidden shrink-0 text-border md:inline">·</span>
            <span className="hidden shrink-0 whitespace-nowrap text-muted-foreground tabular-nums md:inline">
              حتى {formatGregorianSyrianShort(current.expires_at)}
            </span>
          </>
        )}
      </div>

      {/* Mobile full-width readable headline (2 lines max, never squished) */}
      <Link
        href={`/alerts/${current.slug}`}
        className="block font-medium leading-relaxed text-foreground transition-colors line-clamp-2 hover:text-primary hover:underline underline-offset-4 focus-visible:outline-none focus-visible:underline sm:hidden"
      >
        {statusLabel && <span className="text-muted-foreground">{statusLabel} · </span>}
        {current.headline}
      </Link>

      {/* Desktop end-side action link */}
      <Link
        href={`/alerts/${current.slug}`}
        className={cn(
          'hidden shrink-0 font-semibold whitespace-nowrap hover:underline underline-offset-4 sm:inline-block',
          isUrgent ? 'text-destructive' : 'text-primary',
        )}
      >
        {isUrgent ? 'تعليمات السلامة' : 'التفاصيل'}
      </Link>
    </aside>
  );
}
