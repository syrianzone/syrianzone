import { Link } from '@inertiajs/react';
import {
    Bookmark,
    Calendar,
    ChevronLeft,
    GitCompareArrows,
    MapPin,
} from 'lucide-react';
import { Button } from '@/Components/ui/button';
import { cn } from '@/Lib/utils';
import type { UniversityCampusItem } from '@/Domain/universities/types';
import { FeeTierBadge, SectorBadge } from './SectorBadge';
import { UniversityLogo } from './UniversityLogo';

export function CampusCard({
    campus,
    selected,
    saved,
    compared,
    onSelect,
    onToggleSave,
    onToggleCompare,
}: {
    campus: UniversityCampusItem;
    selected: boolean;
    saved: boolean;
    compared: boolean;
    onSelect: (campus: UniversityCampusItem) => void;
    onToggleSave: (slug: string) => void;
    onToggleCompare: (slug: string) => void;
}) {
    const detailHref = campus.is_multi_campus
        ? `${campus.university_url}?campus=${encodeURIComponent(campus.slug)}`
        : campus.university_url;

    return (
        <article
            className={cn(
                'group rounded-xl border bg-card p-3.5 transition-colors',
                selected
                    ? 'border-primary bg-primary/5 ring-1 ring-primary/30'
                    : 'border-border hover:border-primary/40',
            )}
        >
            <div className="flex items-start gap-3">
                <UniversityLogo
                    logoUrl={campus.logo_url}
                    nameAr={campus.university_name_ar}
                    shortName={campus.short_name}
                    sector={campus.sector}
                    size="md"
                />

                <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                        <button
                            type="button"
                            onClick={() => onSelect(campus)}
                            className="min-w-0 text-start focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
                        >
                            <h2 className="text-sm font-bold leading-snug text-foreground group-hover:text-primary">
                                {campus.university_name_ar}
                            </h2>
                            {campus.campus_label_ar && (
                                <p className="mt-0.5 text-xs font-medium text-primary">
                                    {campus.campus_label_ar}
                                </p>
                            )}
                        </button>

                        <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => onToggleSave(campus.slug)}
                            aria-label={saved ? `إزالة ${campus.name_ar} من المحفوظات` : `حفظ ${campus.name_ar}`}
                            aria-pressed={saved}
                            className={cn('h-8 w-8 shrink-0', saved ? 'text-primary' : 'text-muted-foreground')}
                        >
                            <Bookmark className={cn('h-4 w-4', saved && 'fill-current')} aria-hidden="true" />
                        </Button>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                        <SectorBadge sector={campus.sector} className="text-[11px]" />
                        <FeeTierBadge tier={campus.fee_tier} className="text-[11px]" />
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>{campus.city_ar}</span>
                        </span>
                        {campus.founded_year && (
                            <span className="inline-flex items-center gap-1">
                                <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span>
                                    تأسست{' '}
                                    <span dir="ltr" className="font-mono tabular-nums">
                                        {campus.founded_year}
                                    </span>
                                </span>
                            </span>
                        )}
                    </div>

                    {campus.majors.length > 0 && (
                        <p className="line-clamp-1 text-xs text-muted-foreground">
                            <span className="font-medium text-foreground/80">الكليات: </span>
                            {campus.majors
                                .slice(0, 3)
                                .map((m) => m.name_ar)
                                .join(' · ')}
                            {campus.majors.length > 3 ? ` (+${campus.majors.length - 3})` : ''}
                        </p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-2.5">
                        <Button
                            type="button"
                            variant={compared ? 'default' : 'outline'}
                            size="sm"
                            onClick={() => onToggleCompare(campus.slug)}
                            aria-pressed={compared}
                            className="h-7 gap-1 px-2.5 text-xs"
                        >
                            <GitCompareArrows className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{compared ? 'في المقارنة' : 'قارن'}</span>
                        </Button>

                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={() => onSelect(campus)}
                                className="text-xs font-medium text-muted-foreground transition-colors hover:text-primary"
                            >
                                معاينة سريعة
                            </button>
                            <span aria-hidden="true" className="text-border">
                                ·
                            </span>
                            <Link
                                href={detailHref}
                                prefetch
                                className="inline-flex items-center gap-0.5 text-xs font-semibold text-primary hover:underline"
                            >
                                <span>التفاصيل</span>
                                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                            </Link>
                        </div>
                    </div>
                </div>
            </div>
        </article>
    );
}
