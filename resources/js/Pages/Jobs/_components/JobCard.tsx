import { Briefcase, Building2, CalendarClock, ChevronDown, ExternalLink, MapPin, PencilLine } from 'lucide-react';
import { StatusBadge, type StatusTone } from '@/Components/brand/StatusBadge';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import {
    dayAndMonth,
    daysBetween,
    daysLeftLabel,
    governorateCountLabel,
    isLatinText,
    jobPlaceLabel,
    jobRegion,
    locationCountLabel,
    regionLabel,
    type Job,
} from '@/Domain/jobs/jobs';
import { jobEmploymentTypeLabel, jobFieldLabel } from '@/Domain/jobs/vocabulary';
import { normalizeArabic } from '@/Lib/arabic';

function urgency(days: number): StatusTone {
    if (days <= 1) return 'late';
    return days <= 3 ? 'warning' : 'pending';
}

/** The department, unless it only repeats the organisation's name. */
function unitOf(job: Job): string | null {
    if (!job.unit) return null;
    return normalizeArabic(job.organization).includes(normalizeArabic(job.unit)) ? null : job.unit;
}

const variantLinkClass =
    'inline-flex min-h-8 items-center gap-1 rounded-md border border-border bg-muted/40 px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:border-primary/50 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

/**
 * One opening, or a multi-governorate opening grouped into one card.
 * Single openings make the whole card clickable; grouped openings give each
 * governorate its own direct link to that governorate's official announcement
 * (kept in the DOM via native <details> so SSR/crawlers see every link).
 */
export function JobCard({
    job,
    variants,
    today,
    onSuggestEdit,
}: {
    job: Job;
    variants?: readonly Job[];
    today: string;
    onSuggestEdit: (job: Job) => void;
}) {
    const items = variants && variants.length > 1 ? variants : null;
    const distinctGovs = items
        ? new Set(items.map((v) => v.governorate).filter((g): g is string => g !== null))
        : null;
    const isMultiGovernorate = Boolean(
        items && distinctGovs && items.every((v) => v.governorate !== null) && distinctGovs.size === items.length,
    );
    const groupCountLabel = items
        ? isMultiGovernorate
            ? governorateCountLabel(items.length)
            : locationCountLabel(items.length)
        : null;
    const headingId = `job-${job.slug}`;
    const latin = isLatinText(job.title);
    const days = job.deadline ? daysBetween(today, job.deadline) : null;
    const closing = job.deadline ? dayAndMonth(job.deadline) : null;
    const unit = unitOf(job);
    const place = jobPlaceLabel(job);

    return (
        <article
            aria-labelledby={headingId}
            className="relative flex h-full flex-col gap-3 rounded-[calc(var(--radius)+4px)] border border-border bg-card p-4 transition-colors hover:border-primary/50"
        >
            <div className="flex flex-wrap items-center justify-between gap-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                    <Badge variant="node">{jobFieldLabel(job.field)}</Badge>
                    {groupCountLabel && (
                        <Badge variant="secondary" className="tabular-nums">
                            {groupCountLabel}
                        </Badge>
                    )}
                </div>
                {days !== null && <StatusBadge tone={urgency(days)}>{daysLeftLabel(days)}</StatusBadge>}
            </div>

            <h3
                id={headingId}
                dir={latin ? 'ltr' : undefined}
                lang={latin ? 'en' : undefined}
                className={latin ? 'text-end text-base font-bold leading-snug' : 'text-base font-bold leading-snug'}
            >
                {items ? (
                    <span className="text-foreground">{job.title}</span>
                ) : (
                    <a
                        href={job.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-foreground after:absolute after:inset-0 after:rounded-[calc(var(--radius)+4px)] focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
                    >
                        {job.title}
                        <span className="sr-only" dir="rtl" lang="ar">
                            {' '}
                            (يُفتح الإعلان الأصلي في نافذة جديدة)
                        </span>
                    </a>
                )}
            </h3>

            <ul className="grid gap-1.5 text-sm text-muted-foreground">
                <li className="flex items-start gap-2">
                    <Building2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                    <span>
                        <span className="text-foreground">{job.organization}</span>
                        {unit && <span>، {unit}</span>}
                    </span>
                </li>
                {!items && place && (
                    <li className="flex items-start gap-2">
                        <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                        <span>{place}</span>
                    </li>
                )}
                {job.employment_type && (
                    <li className="flex items-start gap-2">
                        <Briefcase className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                        <span>{jobEmploymentTypeLabel(job.employment_type)}</span>
                    </li>
                )}
            </ul>

            {(job.via || job.official_url) && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    {job.via && <span>{`المصدر: ${job.via}`}</span>}
                    {job.official_url && (
                        <a
                            href={job.official_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="relative z-10 inline-flex items-center gap-1 font-medium text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            aria-label={`الإعلان الرسمي على تلغرام: ${job.title} (يُفتح في نافذة جديدة)`}
                        >
                            <span>الإعلان على تلغرام</span>
                            <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
                        </a>
                    )}
                </div>
            )}

            {items && groupCountLabel && (
                <div className="grid gap-2">
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <MapPin className="size-3.5 shrink-0" aria-hidden="true" />
                        <span>
                            {isMultiGovernorate
                                ? 'اختر المحافظة لفتح إعلان التقديم الخاص بها:'
                                : 'اختر مكان العمل لفتح إعلان التقديم الخاص به:'}
                        </span>
                    </div>
                    {items.length <= 4 ? (
                        <ul className="flex flex-wrap gap-1.5">
                            {items.map((variant) => {
                                const label = jobPlaceLabel(variant) ?? regionLabel(jobRegion(variant));
                                return (
                                    <li key={variant.slug}>
                                        <a
                                            href={variant.url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className={variantLinkClass}
                                            aria-label={`${job.title} — ${label} (يُفتح الإعلان الأصلي في نافذة جديدة)`}
                                        >
                                            <span>{label}</span>
                                            <ExternalLink className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
                                        </a>
                                    </li>
                                );
                            })}
                        </ul>
                    ) : (
                        <details className="group rounded-lg border border-border/80 bg-muted/25">
                            <summary className="flex min-h-9 cursor-pointer list-none items-center justify-between gap-2 px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
                                <span>{`عرض روابط التقديم (${groupCountLabel})`}</span>
                                <ChevronDown
                                    className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                                    aria-hidden="true"
                                />
                            </summary>
                            <ul className="flex flex-wrap gap-1.5 border-t border-border/60 p-2.5">
                                {items.map((variant) => {
                                    const label = jobPlaceLabel(variant) ?? regionLabel(jobRegion(variant));
                                    return (
                                        <li key={variant.slug}>
                                            <a
                                                href={variant.url}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className={variantLinkClass}
                                                aria-label={`${job.title} — ${label} (يُفتح الإعلان الأصلي في نافذة جديدة)`}
                                            >
                                                <span>{label}</span>
                                                <ExternalLink className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
                                            </a>
                                        </li>
                                    );
                                })}
                            </ul>
                        </details>
                    )}
                </div>
            )}

            <footer className="mt-auto flex items-center justify-between gap-2 border-t border-border pt-2.5 text-xs text-muted-foreground">
                <span className="flex items-center gap-1.5">
                    <CalendarClock className="size-3.5 shrink-0" aria-hidden="true" />
                    {closing && job.deadline ? (
                        <span>
                            آخر موعد: <time dateTime={job.deadline} className="tabular-nums">{`${closing.day} ${closing.month}`}</time>
                        </span>
                    ) : (
                        <span>لم يُعلن موعد إغلاق</span>
                    )}
                </span>
                <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="relative z-10 h-9 gap-1.5 px-2 text-xs text-muted-foreground hover:text-foreground"
                    onClick={() => onSuggestEdit(job)}
                    aria-label={`اقتراح تعديل: ${job.title}`}
                >
                    <PencilLine className="size-3.5" aria-hidden="true" />
                    <span>اقتراح تعديل</span>
                </Button>
            </footer>
        </article>
    );
}
