import { Link } from '@inertiajs/react';
import {
    ArrowRight,
    ArrowUpLeft,
    Bookmark,
    BookOpen,
    Bus,
    Calendar,
    ExternalLink,
    GitCompareArrows,
    Globe,
    MapPin,
    Navigation,
    PencilLine,
    Phone,
    ShieldCheck,
    Wallet,
} from 'lucide-react';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import { Separator } from '@/Components/ui/separator';
import { cn } from '@/Lib/utils';
import {
    cleanPhoneHref,
    googleMapsDirectionsUrl,
    LANGUAGE_LABELS,
} from '@/Domain/universities/helpers';
import type { UniversityCampusItem } from '@/Domain/universities/types';
import { socialPlatformLabel, socialVisual } from '@/Domain/syofficial/social';
import { FeeTierBadge, SectorBadge } from './SectorBadge';
import { UniversityLogo } from './UniversityLogo';

function isSafeHttpUrl(url?: string | null): url is string {
    if (!url) return false;
    return url.startsWith('https://') || url.startsWith('http://');
}

export function CampusQuickDetail({
    campus,
    siblings,
    saved,
    compared,
    feesAcademicYear,
    onBack,
    onSelectCampus,
    onToggleSave,
    onToggleCompare,
    onSuggestEdit,
}: {
    campus: UniversityCampusItem;
    siblings: readonly UniversityCampusItem[];
    saved: boolean;
    compared: boolean;
    feesAcademicYear?: string;
    onBack: () => void;
    onSelectCampus: (campus: UniversityCampusItem) => void;
    onToggleSave: (slug: string) => void;
    onToggleCompare: (slug: string) => void;
    onSuggestEdit: (campus: UniversityCampusItem) => void;
}) {
    const detailHref = campus.is_multi_campus
        ? `${campus.university_url}?campus=${encodeURIComponent(campus.slug)}`
        : campus.university_url;

    const directionsUrl = googleMapsDirectionsUrl(
        campus.name_ar,
        campus.governorate_ar,
        campus.google_maps_query_ar,
    );

    const socialEntries = Object.entries(campus.socials ?? {}).filter(
        ([key, value]) => key !== 'website' && isSafeHttpUrl(value),
    );

    return (
        <div className="flex h-full flex-col">
            <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
                <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={onBack}
                    className="h-8 gap-1.5 px-2 text-xs font-semibold"
                >
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    <span>العودة إلى القائمة</span>
                </Button>

                <div className="flex items-center gap-1.5">
                    <Button
                        type="button"
                        variant={compared ? 'default' : 'outline'}
                        size="sm"
                        onClick={() => onToggleCompare(campus.slug)}
                        aria-pressed={compared}
                        className="h-8 gap-1 px-2.5 text-xs"
                    >
                        <GitCompareArrows className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{compared ? 'في المقارنة' : 'قارن'}</span>
                    </Button>
                    <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        onClick={() => onToggleSave(campus.slug)}
                        aria-label={saved ? `إزالة ${campus.name_ar} من المحفوظات` : `حفظ ${campus.name_ar}`}
                        aria-pressed={saved}
                        className={cn('h-8 w-8', saved && 'border-primary/40 text-primary')}
                    >
                        <Bookmark className={cn('h-4 w-4', saved && 'fill-current')} aria-hidden="true" />
                    </Button>
                </div>
            </div>

            <div className="flex-1 space-y-5 overflow-y-auto p-4">
                <div className="flex items-start gap-3">
                    <UniversityLogo
                        logoUrl={campus.logo_url}
                        nameAr={campus.university_name_ar}
                        shortName={campus.short_name}
                        sector={campus.sector}
                        size="md"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                        <h2 className="font-display text-base font-extrabold leading-snug text-foreground">
                            {campus.university_name_ar}
                        </h2>
                        {campus.campus_label_ar && (
                            <p className="text-xs font-semibold text-primary">{campus.campus_label_ar}</p>
                        )}
                        <p className="truncate text-xs text-muted-foreground">
                            <bdi dir="ltr">{campus.university_name_en}</bdi>
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 pt-1">
                            <SectorBadge sector={campus.sector} className="text-[11px]" />
                            <FeeTierBadge tier={campus.fee_tier} className="text-[11px]" />
                            {campus.founded_year && (
                                <Badge variant="outline" className="gap-1 text-[11px] font-normal">
                                    <Calendar className="h-3 w-3" aria-hidden="true" />
                                    <span dir="ltr" className="font-mono tabular-nums">
                                        {campus.founded_year}
                                    </span>
                                </Badge>
                            )}
                        </div>
                    </div>
                </div>

                {/* Primary actions */}
                <div className="grid grid-cols-2 gap-2">
                    <Button asChild size="sm" className="gap-1.5">
                        <Link href={detailHref} prefetch>
                            <span>الصفحة الكاملة</span>
                            <ArrowUpLeft className="h-3.5 w-3.5" aria-hidden="true" />
                        </Link>
                    </Button>
                    <Button asChild size="sm" variant="outline" className="gap-1.5">
                        <a href={directionsUrl} target="_blank" rel="noopener noreferrer">
                            <Navigation className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>الاتجاهات (GPS)</span>
                        </a>
                    </Button>
                </div>

                {/* Sibling campuses switcher */}
                {siblings.length > 0 && (
                    <div className="space-y-2 rounded-xl border border-border/80 bg-muted/25 p-3">
                        <p className="text-xs font-bold text-foreground">
                            فروع أخرى تابعة لـ {campus.university_name_ar} ({siblings.length + 1} فروع)
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                            {siblings.map((sib) => (
                                <button
                                    key={sib.slug}
                                    type="button"
                                    onClick={() => onSelectCampus(sib)}
                                    className="rounded-lg border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:border-primary/40 hover:text-primary"
                                >
                                    {sib.campus_label_ar || sib.city_ar}
                                </button>
                            ))}
                        </div>
                    </div>
                )}

                <p className="text-sm leading-relaxed text-foreground/90">{campus.briefing_ar}</p>

                {/* Tuition & Fees */}
                <div className="space-y-2 rounded-xl border border-border bg-muted/25 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                        <h3 className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                            <Wallet className="h-4 w-4 text-primary" aria-hidden="true" />
                            <span>الرسوم والأقساط الإرشادية</span>
                        </h3>
                        {feesAcademicYear && (
                            <span dir="ltr" className="font-mono text-[11px] tabular-nums text-muted-foreground">
                                {feesAcademicYear}
                            </span>
                        )}
                    </div>
                    <p className="text-xs font-semibold text-foreground">{campus.fees_summary_ar}</p>
                    {campus.fees_annual_range_syp && (
                        <p className="text-xs text-muted-foreground">{campus.fees_annual_range_syp}</p>
                    )}
                    {campus.fees_annual_range_usd && (
                        <p className="text-xs text-muted-foreground">{campus.fees_annual_range_usd}</p>
                    )}
                    {campus.fees_notes_ar && (
                        <p className="border-t border-border/60 pt-2 text-xs leading-relaxed text-muted-foreground">
                            {campus.fees_notes_ar}
                        </p>
                    )}
                </div>

                {/* Majors */}
                {campus.majors.length > 0 && (
                    <div className="space-y-2">
                        <h3 className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                            <BookOpen className="h-4 w-4 text-primary" aria-hidden="true" />
                            <span>الكليات والاختصاصات ({campus.majors.length})</span>
                        </h3>
                        <ul className="space-y-1.5">
                            {campus.majors.map((major) => (
                                <li
                                    key={`${major.name_ar}-${major.degree_ar}`}
                                    className="flex items-start justify-between gap-2 rounded-lg border border-border/70 bg-card px-3 py-2 text-xs"
                                >
                                    <span className="font-medium text-foreground">{major.name_ar}</span>
                                    {major.duration_years && (
                                        <span className="shrink-0 tabular-nums text-muted-foreground">
                                            {major.duration_years} سنوات
                                        </span>
                                    )}
                                </li>
                            ))}
                        </ul>
                    </div>
                )}

                {/* Languages & Location */}
                <div className="space-y-2 text-xs">
                    <div className="flex items-start gap-2 text-muted-foreground">
                        <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                        <div>
                            <p className="font-semibold text-foreground">
                                {campus.city_ar} ·{' '}
                                <Link
                                    href={`/governorates/${campus.governorate_id}`}
                                    className="text-primary hover:underline"
                                >
                                    محافظة {campus.governorate_ar}
                                </Link>
                            </p>
                            {campus.address_ar && <p className="mt-0.5">{campus.address_ar}</p>}
                        </div>
                    </div>

                    {campus.languages.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-muted-foreground">لغات التدريس:</span>
                            {campus.languages.map((lang) => (
                                <Badge key={lang} variant="outline" className="text-[11px] font-normal">
                                    {LANGUAGE_LABELS[lang]}
                                </Badge>
                            ))}
                        </div>
                    )}

                    {campus.phones.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                            {campus.phones.map((phone) => (
                                <a
                                    key={phone}
                                    href={cleanPhoneHref(phone)}
                                    className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1 font-mono text-xs text-foreground transition-colors hover:border-primary/40 hover:text-primary"
                                >
                                    <Phone className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                                    <bdi dir="ltr">{phone}</bdi>
                                </a>
                            ))}
                        </div>
                    )}
                </div>

                {/* Live cross-links: Official website, GovWeb health, SyOfficial socials, Transit */}
                <Separator />
                <div className="flex flex-wrap gap-2">
                    {isSafeHttpUrl(campus.website_url) && (
                        <a
                            href={campus.website_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-primary/30 bg-primary/5 px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/10"
                        >
                            <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>الموقع الرسمي</span>
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                    )}

                    {campus.gov_web && (
                        <Link
                            href={campus.gov_web.url}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-primary/40 hover:text-primary"
                        >
                            <ShieldCheck className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                            <span>
                                مرصد الموقع
                                {campus.gov_web.score !== null ? ` (${campus.gov_web.score}/100)` : ''}
                            </span>
                        </Link>
                    )}

                    {campus.transit_url && (
                        <Link
                            href={campus.transit_url}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-primary/40 hover:text-primary"
                        >
                            <Bus className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                            <span>مواصلات {campus.transit_city_ar}</span>
                        </Link>
                    )}

                    {socialEntries.map(([platform, url]) => {
                        const { Icon, iconClass } = socialVisual(platform);
                        return (
                            <a
                                key={platform}
                                href={url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-primary/40"
                            >
                                <Icon className={cn('h-3.5 w-3.5', iconClass)} aria-hidden="true" />
                                <span>{socialPlatformLabel(platform, 'ar')}</span>
                            </a>
                        );
                    })}
                </div>

                <div className="pt-1">
                    <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => onSuggestEdit(campus)}
                        className="h-8 gap-1.5 px-2 text-xs text-muted-foreground hover:text-primary"
                    >
                        <PencilLine className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>اقترح تصحيحاً أو تحديثاً لهذه الجامعة</span>
                    </Button>
                </div>
            </div>
        </div>
    );
}
