import { Link } from '@inertiajs/react';
import { ArrowUpLeft, CalendarClock, MapPin } from 'lucide-react';
import { StatusBadge } from '@/Components/brand/StatusBadge';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import type { EmergencyAlertSummary } from '@/Domain/alerts/types';
import {
  categoryLabel,
  isCurrentLifecycle,
  lifecycleMeta,
  parseOfficialLines,
  severityMeta,
} from '@/Domain/alerts/vocabulary';
import { formatGregorianSyrianShort, formatSyrianDateTime } from '@/Lib/syrian-date';
import { cn } from '@/Lib/utils';

interface AlertCardProps {
  alert: EmergencyAlertSummary;
  governorateNames: ReadonlyMap<string, string>;
  isSelected?: boolean;
  onFocusOnMap?: (slug: string) => void;
}

/**
 * Clean editorial alert card:
 * - Single node category badge on the start side, single semantic status pill on the end side.
 * - Plain-text location, description, and timing metadata (zero stacked pill clutter).
 * - Clean footer with primary «التفاصيل والتعليمات» CTA and secondary «العرض على الخريطة» on the left.
 */
export function AlertCard({
  alert,
  governorateNames,
  isSelected = false,
  onFocusOnMap,
}: AlertCardProps) {
  const sev = severityMeta(alert.severity);
  const life = lifecycleMeta(alert.lifecycle_status);
  const isCurrent = isCurrentLifecycle(alert.lifecycle_status);
  const hasGeometry = Boolean(alert.geojson && alert.geojson.features.length > 0);
  const firstDescription = parseOfficialLines(alert.description)[0] ?? null;
  const headingId = `alert-${alert.slug}`;

  const areaText = alert.area_summary || (alert.is_nationwide ? 'عموم المناطق السورية' : null);
  const govList = alert.governorates
    .map((id) => governorateNames.get(id) ?? id)
    .filter((name) => !areaText || !areaText.includes(name));
  const extraGovs = govList.length > 0 && govList.length <= 4 ? govList.join('، ') : null;

  return (
    <article
      aria-labelledby={headingId}
      className={cn(
        'flex h-full flex-col gap-3 rounded-[calc(var(--radius)+4px)] border bg-card p-4 transition-colors',
        isSelected
          ? 'border-primary ring-2 ring-primary/20'
          : isCurrent
            ? 'border-border hover:border-primary/50'
            : 'border-border/75 bg-muted/15 hover:border-border',
      )}
    >
      {/* Top metadata row: category node (start) + single status pill (end) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Badge variant="node">{categoryLabel(alert.category)}</Badge>
          {!isCurrent && (
            <span className="text-xs font-medium text-muted-foreground">{life.label}</span>
          )}
          {alert.lifecycle_status === 'upcoming' && (
            <span className="text-xs font-medium text-warning">قادم</span>
          )}
        </div>

        <StatusBadge tone={isCurrent ? sev.tone : 'pending'}>
          {sev.shortLabel}
        </StatusBadge>
      </div>

      {/* Headline */}
      <h3
        id={headingId}
        className="line-clamp-2 font-display text-base font-bold leading-snug text-foreground"
      >
        <Link
          href={`/alerts/${alert.slug}`}
          className="text-foreground transition-colors hover:text-primary focus-visible:outline-none focus-visible:underline"
        >
          {alert.headline}
        </Link>
      </h3>

      {/* Plain-text location, summary, and time metadata */}
      <div className="space-y-2 text-sm text-muted-foreground">
        {areaText && (
          <div className="flex items-start gap-2">
            <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="leading-snug">
              <span className="text-foreground">{areaText}</span>
              {extraGovs && <span className="text-muted-foreground"> — {extraGovs}</span>}
            </span>
          </div>
        )}

        {firstDescription && (
          <p className="line-clamp-2 text-xs sm:text-[13px] leading-relaxed text-muted-foreground">
            {firstDescription}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <CalendarClock className="size-3.5 shrink-0" aria-hidden="true" />
            {isCurrent && alert.expires_at ? (
              <span>
                حتى <span className="tabular-nums text-foreground/90">{formatSyrianDateTime(alert.expires_at)}</span>
              </span>
            ) : (
              <span>
                صدر <span className="tabular-nums">{formatGregorianSyrianShort(alert.sent_at)}</span>
              </span>
            )}
          </span>
        </div>
      </div>

      {/* Footer actions: primary «التفاصيل والتعليمات» + left «العرض على الخريطة» */}
      <footer className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3">
        <Button size="sm" asChild className="h-8 gap-1.5 px-3 text-xs">
          <Link href={`/alerts/${alert.slug}`}>
            <span>التفاصيل والتعليمات</span>
            <ArrowUpLeft className="size-3.5" aria-hidden="true" />
          </Link>
        </Button>

        {hasGeometry && onFocusOnMap && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 gap-1.5 px-3 text-xs"
            onClick={() => onFocusOnMap(alert.slug)}
          >
            <MapPin className="size-3.5" aria-hidden="true" />
            <span>العرض على الخريطة</span>
          </Button>
        )}
      </footer>
    </article>
  );
}
