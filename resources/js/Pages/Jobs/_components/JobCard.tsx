import { Briefcase, Building2, CalendarClock, MapPin, PencilLine } from 'lucide-react';
import { StatusBadge, type StatusTone } from '@/Components/brand/StatusBadge';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import { dayAndMonth, daysBetween, daysLeftLabel, isLatinText, jobPlaceLabel, type Job } from '@/Domain/jobs/jobs';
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

/** One opening. The whole card opens the original announcement; only «اقتراح تعديل» sits above it. */
export function JobCard({ job, today, onSuggestEdit }: { job: Job; today: string; onSuggestEdit: (job: Job) => void }) {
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
                <Badge variant="node">{jobFieldLabel(job.field)}</Badge>
                {days !== null && <StatusBadge tone={urgency(days)}>{daysLeftLabel(days)}</StatusBadge>}
            </div>

            <h3
                id={headingId}
                dir={latin ? 'ltr' : undefined}
                lang={latin ? 'en' : undefined}
                className={latin ? 'text-end text-base font-bold leading-snug' : 'text-base font-bold leading-snug'}
            >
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
            </h3>

            <ul className="grid gap-1.5 text-sm text-muted-foreground">
                <li className="flex items-start gap-2">
                    <Building2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                    <span>
                        <span className="text-foreground">{job.organization}</span>
                        {unit && <span>، {unit}</span>}
                    </span>
                </li>
                {place && (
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
