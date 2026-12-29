import { Link } from '@inertiajs/react';
import { Calendar, ChevronLeft, FileText, GitBranch, Landmark } from 'lucide-react';
import { Card, CardContent } from '@/Components/ui/card';
import { Badge } from '@/Components/ui/badge';
import OfficialAvatar from '@/Domain/govtcvs/OfficialAvatar';
import { formatGovtDate } from '@/Domain/govtcvs/constants';
import {
    MINISTRY_STATUS_LABELS,
    type MinistrySummary,
} from '@/Domain/ministries/types';
import { cn } from '@/Lib/utils';
import { formatTenureDurationAr, ministryOriginBadge } from '../_lib/timelineModel';

interface CabinetCardProps {
    ministry: MinistrySummary;
    priority?: boolean;
    /** Optional CSS variable (e.g. `var(--min-track-merge)`) coloring the avatar ring to match the active lens. */
    ringColorVar?: string;
    /** Optional lens-specific pill label; falls back to ministry status / restructuring origin badge. */
    lensBadge?: string | null;
    /** Elevated layout for the executive apex (Presidency & General Secretariat). */
    featured?: boolean;
    className?: string;
}

export function CabinetCard({
    ministry,
    priority = false,
    ringColorVar,
    lensBadge,
    featured = false,
    className,
}: CabinetCardProps) {
    const holder = ministry.current_holder;
    const origin = ministry.status === 'current' ? ministryOriginBadge(ministry) : null;
    const duration = holder ? formatTenureDurationAr(holder.start_date, holder.end_date) : null;
    const detailsLabel =
        ministry.kind === 'sovereign' ? 'سجل الجهة والحسابات' : 'تاريخ الوزارة والحسابات';

    return (
        <Card
            className={cn(
                'group relative flex h-full flex-col justify-between border-border/80 bg-card transition-colors hover:border-primary/45',
                className,
            )}
        >
            <CardContent
                className={cn(
                    'flex flex-1 flex-col justify-between gap-3.5',
                    featured ? 'p-4 sm:p-5' : 'p-4 sm:p-5',
                )}
            >
                <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                        <h3
                            className={cn(
                                'font-bold leading-snug text-foreground',
                                featured ? 'font-display text-base sm:text-lg' : 'text-[15px]',
                            )}
                        >
                            <Link
                                href={`/ministries/${ministry.slug}`}
                                className="rounded-xs hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                                {ministry.name_ar}
                            </Link>
                        </h3>

                        {ministry.status !== 'current' ? (
                            <Badge variant="outline" className="shrink-0 text-xs">
                                {MINISTRY_STATUS_LABELS[ministry.status]}
                            </Badge>
                        ) : lensBadge ? (
                            <Badge variant="secondary" className="shrink-0 text-[11px] font-semibold">
                                {lensBadge}
                            </Badge>
                        ) : origin && origin.key !== 'steady' ? (
                            <Badge variant="secondary" className="shrink-0 gap-1 text-[11px]">
                                <GitBranch className="h-3 w-3" aria-hidden="true" />
                                <span>{origin.label}</span>
                            </Badge>
                        ) : null}
                    </div>

                    {holder ? (
                        <div className="flex items-center gap-3.5">
                            <div
                                className="shrink-0 rounded-full p-0.5 transition-transform duration-200 group-hover:scale-[1.03]"
                                style={
                                    ringColorVar
                                        ? { boxShadow: `0 0 0 2px hsl(${ringColorVar} / 0.8)` }
                                        : undefined
                                }
                            >
                                <OfficialAvatar
                                    name={holder.name}
                                    resolvedPortraitUrl={holder.portrait_url}
                                    size={featured ? 68 : 54}
                                    priority={priority}
                                    className={ringColorVar ? undefined : 'ring-2 ring-border/75'}
                                />
                            </div>
                            <div className="min-w-0 flex-1 space-y-1">
                                <p
                                    className={cn(
                                        'truncate font-bold text-foreground',
                                        featured ? 'text-base' : 'text-sm',
                                    )}
                                >
                                    {holder.name}
                                </p>
                                <p className="line-clamp-1 text-xs text-muted-foreground">
                                    {holder.title}
                                </p>
                                {holder.start_date && (
                                    <p className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground">
                                        <span className="inline-flex items-center gap-1">
                                            <Calendar
                                                className="h-3 w-3 shrink-0"
                                                aria-hidden="true"
                                            />
                                            <span>منذ</span>
                                            <time
                                                dateTime={holder.start_date}
                                                className="tabular-nums font-medium text-foreground"
                                            >
                                                {formatGovtDate(holder.start_date)}
                                            </time>
                                        </span>
                                        {duration && (
                                            <span className="tabular-nums text-muted-foreground">
                                                · {duration}
                                            </span>
                                        )}
                                    </p>
                                )}
                            </div>
                        </div>
                    ) : (
                        <div className="flex items-center gap-2.5 rounded-lg border border-dashed border-border bg-muted/30 px-3 py-2.5 text-xs text-muted-foreground">
                            <Landmark className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>
                                {ministry.lineage_summary_ar ??
                                    'وزارة تاريخية أُعيد تنظيمها ضمن التعديلات الوزارية.'}
                            </span>
                        </div>
                    )}

                    {holder?.decree && (
                        <p className="text-xs text-muted-foreground">
                            <span className="inline-flex items-center rounded-md border border-border bg-muted/50 px-2 py-0.5 font-medium text-foreground">
                                {holder.decree}
                            </span>
                        </p>
                    )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/65 pt-2.5 text-xs">
                    <Link
                        href={`/ministries/${ministry.slug}`}
                        className="inline-flex min-h-9 items-center gap-1 rounded-sm font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                        <span>{detailsLabel}</span>
                        <ChevronLeft className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    </Link>

                    {holder?.govtcvs_url && (
                        <Link
                            href={holder.govtcvs_url}
                            className="inline-flex min-h-9 items-center gap-1 rounded-md border border-border bg-muted/40 px-2.5 py-1 font-medium text-foreground transition-colors hover:border-primary/40 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                            <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>السيرة الذاتية</span>
                        </Link>
                    )}
                </div>
            </CardContent>
        </Card>
    );
}
