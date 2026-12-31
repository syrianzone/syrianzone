import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from '@inertiajs/react';
import {
    ArrowUpLeft,
    BookOpen,
    Briefcase,
    Building2,
    Bus,
    Calendar,
    CheckCircle2,
    ChevronLeft,
    ExternalLink,
    GitCompareArrows,
    Globe,
    GraduationCap,
    Languages,
    Mail,
    MapPin,
    Navigation,
    PencilLine,
    Phone,
    ShieldCheck,
    Wallet,
} from 'lucide-react';
import MainLayout from '@/Layouts/MainLayout';
import { PageBody, PageHeader } from '@/Components/layout';
import { ResponsiveTable } from '@/Components/directory/ResponsiveTable';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import { Card, CardContent } from '@/Components/ui/card';
import { TableCell, TableHead, TableRow } from '@/Components/ui/table';
import DirectorySuggestionDialog from '@/Domain/suggestions/DirectorySuggestionDialog';
import { socialPlatformLabel, socialVisual } from '@/Domain/syofficial/social';
import {
    cleanPhoneHref,
    googleMapsDirectionsUrl,
    LANGUAGE_LABELS,
    SECTOR_LABELS,
} from '@/Domain/universities/helpers';
import type { UniversityShowProps } from '@/Domain/universities/types';
import { useTabList } from '@/Lib/useTabList';
import { cn } from '@/Lib/utils';
import { AttributionFooter } from './_components/AttributionFooter';
import { FeeTierBadge, SectorBadge } from './_components/SectorBadge';
import { UniversityLogo } from './_components/UniversityLogo';
import type { UniversityMapPin } from './_components/UniversitiesMap';

const UniversitiesMap = lazy(() =>
    import('./_components/UniversitiesMap').then((m) => ({ default: m.UniversitiesMap })),
);

function isSafeHttpUrl(url?: string | null): url is string {
    if (!url) return false;
    return url.startsWith('https://') || url.startsWith('http://');
}

export default function UniversityShow({
    university,
    related,
    related_by_governorate,
    meta,
}: UniversityShowProps) {
    const [mounted, setMounted] = useState(false);
    const [suggestOpen, setSuggestOpen] = useState(false);

    const campusSlugs = useMemo(
        () => university.campuses.map((c) => c.slug),
        [university.campuses],
    );

    const [activeCampusSlug, setActiveCampusSlug] = useState<string>(
        university.campuses[0]?.slug ?? '',
    );

    const [focus, setFocus] = useState<{ lng: number; lat: number; zoom?: number; key: number } | null>(null);
    const focusSeqRef = useRef(0);

    useEffect(() => {
        setMounted(true);
        const param = new URLSearchParams(window.location.search).get('campus');
        if (!param) return;
        const target = university.campuses.find((c) => c.slug === param);
        if (target && target.slug !== university.campuses[0]?.slug) {
            setActiveCampusSlug(target.slug);
            setFocus({ lng: target.lng, lat: target.lat, zoom: 13.5, key: ++focusSeqRef.current });
        }
    }, [university.campuses]);

    const activeCampus =
        university.campuses.find((c) => c.slug === activeCampusSlug) ?? university.campuses[0];

    const campusTabs = useTabList({
        ids: campusSlugs,
        active: activeCampus?.slug ?? '',
        onChange: (slug) => {
            setActiveCampusSlug(slug);
            const target = university.campuses.find((c) => c.slug === slug);
            if (target) {
                setFocus({ lng: target.lng, lat: target.lat, zoom: 13.5, key: ++focusSeqRef.current });
            }
        },
    });

    const mapPins = useMemo<UniversityMapPin[]>(
        () =>
            university.campuses.map((c) => ({
                id: c.id,
                slug: c.slug,
                name_ar: c.campus_label_ar ? `${university.name_ar} — ${c.campus_label_ar}` : university.name_ar,
                city_ar: c.city_ar,
                sector: university.sector,
                lat: c.lat,
                lng: c.lng,
            })),
        [university],
    );

    const socialEntries = Object.entries(university.socials ?? {}).filter(
        ([key, value]) => key !== 'website' && isSafeHttpUrl(value),
    );

    const directionsUrl = activeCampus
        ? googleMapsDirectionsUrl(
              activeCampus.name_ar,
              activeCampus.governorate_ar,
              activeCampus.google_maps_query_ar,
          )
        : null;

    return (
        <MainLayout>
            <div dir="rtl">
                <PageHeader
                    breadcrumbs={[
                        { label: 'الجامعات السورية', href: '/universities' },
                        { label: university.name_ar },
                    ]}
                    leading={
                        <UniversityLogo
                            logoUrl={university.logo_url}
                            nameAr={university.name_ar}
                            shortName={university.short_name}
                            sector={university.sector}
                            size="lg"
                        />
                    }
                    title={university.name_ar}
                    subtitle={
                        <span dir="ltr" className="inline-flex flex-wrap items-center gap-2">
                            <span>{university.name_en}</span>
                            {university.short_name && (
                                <Badge variant="outline" className="font-mono text-xs">
                                    {university.short_name}
                                </Badge>
                            )}
                        </span>
                    }
                    meta={
                        <>
                            <SectorBadge sector={university.sector} />
                            <FeeTierBadge tier={university.fee_tier} />
                            {university.founded_year && (
                                <Badge variant="outline" className="gap-1 text-xs font-normal">
                                    <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span>
                                        تأسست{' '}
                                        <span dir="ltr" className="font-mono font-semibold tabular-nums">
                                            {university.founded_year}
                                        </span>
                                    </span>
                                </Badge>
                            )}
                            {university.campuses_count > 1 && (
                                <Badge variant="secondary" className="text-xs">
                                    {university.campuses_count} فروع ومجمعات
                                </Badge>
                            )}
                        </>
                    }
                    description={university.briefing_ar}
                    actions={
                        <div className="flex flex-wrap items-center gap-2">
                            {isSafeHttpUrl(university.website_url) && (
                                <Button asChild size="sm" className="gap-1.5">
                                    <a href={university.website_url} target="_blank" rel="noopener noreferrer">
                                        <Globe className="h-4 w-4" aria-hidden="true" />
                                        <span>الموقع الرسمي</span>
                                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                                    </a>
                                </Button>
                            )}
                            {activeCampus && (
                                <Button asChild size="sm" variant="outline" className="gap-1.5">
                                    <Link href={`/universities?compare=${encodeURIComponent(activeCampus.slug)}`}>
                                        <GitCompareArrows className="h-4 w-4" aria-hidden="true" />
                                        <span>قارن مع جامعات أخرى</span>
                                    </Link>
                                </Button>
                            )}
                            {university.gov_web && (
                                <Button asChild size="sm" variant="outline" className="gap-1.5">
                                    <Link href={university.gov_web.url} prefetch>
                                        <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
                                        <span>
                                            تقييم الموقع
                                            {university.gov_web.score !== null
                                                ? ` (${university.gov_web.score}/100)`
                                                : ''}
                                        </span>
                                        <ArrowUpLeft className="h-3.5 w-3.5" aria-hidden="true" />
                                    </Link>
                                </Button>
                            )}
                            <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => setSuggestOpen(true)}
                                className="gap-1.5"
                            >
                                <PencilLine className="h-4 w-4" aria-hidden="true" />
                                <span>اقترح تعديلاً</span>
                            </Button>
                        </div>
                    }
                    divider
                />

                <PageBody className="space-y-8 pt-6">
                    {/* Multi-campus switcher */}
                    {university.campuses.length > 1 && (
                        <section aria-label="الفروع والمجمعات الجامعية" className="space-y-3">
                            <h2 className="flex items-center gap-2 font-display text-base font-extrabold text-foreground">
                                <Building2 className="h-5 w-5 text-primary" aria-hidden="true" />
                                <span>اختر المجمع أو الفرع ({university.campuses.length})</span>
                            </h2>
                            <div
                                {...campusTabs.tabListProps}
                                aria-label="مجمعات وفروع الجامعة"
                                className="flex flex-wrap gap-1.5 rounded-xl border border-border bg-muted/40 p-1.5"
                            >
                                {university.campuses.map((c) => (
                                    <button
                                        key={c.slug}
                                        type="button"
                                        {...campusTabs.tabProps(c.slug)}
                                        className={cn(
                                            'rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors sm:text-sm',
                                            activeCampus?.slug === c.slug
                                                ? 'bg-background text-primary shadow-xs'
                                                : 'text-muted-foreground hover:text-foreground',
                                        )}
                                    >
                                        {c.campus_label_ar || c.city_ar}
                                    </button>
                                ))}
                            </div>
                        </section>
                    )}

                    {/* Location Map + Overview Split */}
                    {activeCampus && (
                        <section aria-labelledby="campus-overview-heading" className="grid grid-cols-1 gap-5 lg:grid-cols-12">
                            <div className="space-y-4 lg:col-span-7">
                                <Card className="border-border bg-card">
                                    <CardContent className="space-y-4 p-5">
                                        <div className="space-y-1">
                                            <h2
                                                id="campus-overview-heading"
                                                className="font-display text-lg font-extrabold text-foreground"
                                            >
                                                {activeCampus.campus_label_ar
                                                    ? `${university.name_ar} — ${activeCampus.campus_label_ar}`
                                                    : 'نبذة عن الجامعة'}
                                            </h2>
                                            <p className="text-sm leading-relaxed text-muted-foreground">
                                                {activeCampus.briefing_ar}
                                            </p>
                                        </div>

                                        {activeCampus.highlights.length > 0 && (
                                            <div className="space-y-2 border-t border-border/70 pt-4">
                                                <h3 className="text-xs font-bold text-foreground">أبرز المميزات</h3>
                                                <ul className="space-y-1.5">
                                                    {activeCampus.highlights.map((h) => (
                                                        <li
                                                            key={h}
                                                            className="flex items-start gap-2 text-sm text-foreground/90"
                                                        >
                                                            <CheckCircle2
                                                                className="mt-0.5 h-4 w-4 shrink-0 text-primary"
                                                                aria-hidden="true"
                                                            />
                                                            <span>{h}</span>
                                                        </li>
                                                    ))}
                                                </ul>
                                            </div>
                                        )}

                                        <dl className="grid grid-cols-1 gap-4 border-t border-border/70 pt-4 text-sm sm:grid-cols-2">
                                            <div>
                                                <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                                    <MapPin className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                                                    <span>الموقع والمحافظة</span>
                                                </dt>
                                                <dd className="mt-1 font-semibold text-foreground">
                                                    {activeCampus.city_ar} ·{' '}
                                                    <Link
                                                        href={`/governorates/${activeCampus.governorate_id}`}
                                                        className="text-primary hover:underline"
                                                    >
                                                        محافظة {activeCampus.governorate_ar}
                                                    </Link>
                                                </dd>
                                                {activeCampus.address_ar && (
                                                    <dd className="mt-0.5 text-xs text-muted-foreground">
                                                        {activeCampus.address_ar}
                                                    </dd>
                                                )}
                                            </div>

                                            <div>
                                                <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                                    <Languages className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                                                    <span>لغات التدريس</span>
                                                </dt>
                                                <dd className="mt-1 flex flex-wrap gap-1.5">
                                                    {university.languages.map((lang) => (
                                                        <Badge key={lang} variant="secondary" className="text-xs">
                                                            {LANGUAGE_LABELS[lang]}
                                                        </Badge>
                                                    ))}
                                                </dd>
                                            </div>
                                        </dl>

                                        {/* Contact & Cross-links */}
                                        <div className="flex flex-wrap items-center gap-2 border-t border-border/70 pt-4">
                                            {directionsUrl && (
                                                <Button asChild size="sm" variant="outline" className="gap-1.5">
                                                    <a href={directionsUrl} target="_blank" rel="noopener noreferrer">
                                                        <Navigation className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                                                        <span>افتح في خرائط جوجل</span>
                                                    </a>
                                                </Button>
                                            )}

                                            {activeCampus.transit_url && (
                                                <Button asChild size="sm" variant="outline" className="gap-1.5">
                                                    <Link href={activeCampus.transit_url}>
                                                        <Bus className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                                                        <span>خطوط المواصلات في {activeCampus.transit_city_ar}</span>
                                                    </Link>
                                                </Button>
                                            )}

                                            {isSafeHttpUrl(university.jobs_portal_url) && (
                                                <Button asChild size="sm" variant="outline" className="gap-1.5">
                                                    <a
                                                        href={university.jobs_portal_url}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                    >
                                                        <Briefcase className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                                                        <span>شواغر الجامعة</span>
                                                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                                                    </a>
                                                </Button>
                                            )}

                                            {activeCampus.phones.map((phone) => (
                                                <Button key={phone} asChild size="sm" variant="outline" className="gap-1.5 font-mono">
                                                    <a href={cleanPhoneHref(phone)}>
                                                        <Phone className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                                                        <bdi dir="ltr">{phone}</bdi>
                                                    </a>
                                                </Button>
                                            ))}

                                            {activeCampus.email && (
                                                <Button asChild size="sm" variant="outline" className="gap-1.5">
                                                    <a href={`mailto:${activeCampus.email}`}>
                                                        <Mail className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                                                        <bdi dir="ltr">{activeCampus.email}</bdi>
                                                    </a>
                                                </Button>
                                            )}
                                        </div>
                                    </CardContent>
                                </Card>

                                {/* Verified Official Accounts (live from SyOfficial) */}
                                {socialEntries.length > 0 && (
                                    <div className="rounded-2xl border border-border bg-card p-4 space-y-2.5">
                                        <div className="flex items-center justify-between gap-2">
                                            <h3 className="text-xs font-bold text-foreground">
                                                الحسابات الرسمية الموثّقة
                                            </h3>
                                            <Link
                                                href="/syofficial"
                                                className="text-xs font-semibold text-primary hover:underline"
                                            >
                                                دليل الحسابات الرسمية
                                            </Link>
                                        </div>
                                        <div className="flex flex-wrap gap-2">
                                            {socialEntries.map(([platform, url]) => {
                                                const { Icon, iconClass } = socialVisual(platform);
                                                return (
                                                    <a
                                                        key={platform}
                                                        href={url}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-primary/40"
                                                    >
                                                        <Icon className={cn('h-3.5 w-3.5', iconClass)} aria-hidden="true" />
                                                        <span>{socialPlatformLabel(platform, 'ar')}</span>
                                                    </a>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )}
                            </div>

                            {/* Embedded MapLibre Map */}
                            <div className="h-[340px] lg:col-span-5 lg:h-auto lg:min-h-[360px]">
                                {mounted ? (
                                    <Suspense
                                        fallback={
                                            <div className="flex h-full w-full items-center justify-center rounded-2xl border border-border bg-muted/30 text-xs text-muted-foreground">
                                                جارٍ تحميل خريطة الموقع…
                                            </div>
                                        }
                                    >
                                        <UniversitiesMap
                                            pins={mapPins}
                                            selectedSlug={activeCampus.slug}
                                            focus={focus}
                                            initialCenter={[activeCampus.lng, activeCampus.lat]}
                                            initialZoom={university.campuses.length > 1 ? 11.2 : 13.5}
                                            cluster={false}
                                            showLegend={false}
                                            onSelectSlug={(slug) => setActiveCampusSlug(slug)}
                                            className="h-full w-full"
                                        />
                                    </Suspense>
                                ) : (
                                    <div className="flex h-full w-full items-center justify-center rounded-2xl border border-border bg-muted/30 text-xs text-muted-foreground">
                                        موقع الجامعة على الخريطة
                                    </div>
                                )}
                            </div>
                        </section>
                    )}

                    {/* Tuition & Admission */}
                    <section aria-labelledby="fees-heading" className="grid grid-cols-1 gap-4 border-t border-border pt-6 lg:grid-cols-2">
                        <Card className="border-border bg-card">
                            <CardContent className="space-y-3 p-5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <h2
                                        id="fees-heading"
                                        className="flex items-center gap-2 font-display text-base font-extrabold text-foreground"
                                    >
                                        <Wallet className="h-5 w-5 text-primary" aria-hidden="true" />
                                        <span>الرسوم والأقساط الإرشادية</span>
                                    </h2>
                                    <FeeTierBadge tier={university.fee_tier} />
                                </div>

                                <p className="text-sm font-semibold text-foreground">
                                    {university.fees_summary_ar}
                                </p>

                                {university.fees_annual_range_syp && (
                                    <p className="rounded-lg bg-muted/40 px-3 py-2 text-xs font-medium text-foreground">
                                        {university.fees_annual_range_syp}
                                    </p>
                                )}

                                {university.fees_annual_range_usd && (
                                    <p className="rounded-lg bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                                        {university.fees_annual_range_usd}
                                    </p>
                                )}

                                {(activeCampus?.fees_notes_ar || university.fees_notes_ar) && (
                                    <p className="text-xs leading-relaxed text-muted-foreground">
                                        {activeCampus?.fees_notes_ar || university.fees_notes_ar}
                                    </p>
                                )}
                            </CardContent>
                        </Card>

                        <Card className="border-border bg-card">
                            <CardContent className="space-y-3 p-5">
                                <h2 className="flex items-center gap-2 font-display text-base font-extrabold text-foreground">
                                    <GraduationCap className="h-5 w-5 text-primary" aria-hidden="true" />
                                    <span>القبول والمرافق الجامعية</span>
                                </h2>

                                {university.admission_note_ar && (
                                    <p className="text-sm leading-relaxed text-foreground/90">
                                        {university.admission_note_ar}
                                    </p>
                                )}

                                {activeCampus && activeCampus.facilities.length > 0 && (
                                    <div className="space-y-2 border-t border-border/70 pt-3">
                                        <h3 className="text-xs font-bold text-muted-foreground">المرافق والخدمات</h3>
                                        <ul className="flex flex-wrap gap-1.5">
                                            {activeCampus.facilities.map((facility) => (
                                                <li key={facility}>
                                                    <Badge variant="outline" className="text-xs font-normal">
                                                        {facility}
                                                    </Badge>
                                                </li>
                                            ))}
                                        </ul>
                                    </div>
                                )}
                            </CardContent>
                        </Card>
                    </section>

                    {/* Faculties & Majors */}
                    {activeCampus && activeCampus.majors.length > 0 && (
                        <section aria-labelledby="majors-heading" className="space-y-4 border-t border-border pt-6">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <h2
                                    id="majors-heading"
                                    className="flex items-center gap-2 font-display text-lg font-extrabold text-foreground"
                                >
                                    <BookOpen className="h-5 w-5 text-primary" aria-hidden="true" />
                                    <span>الكليات والاختصاصات ({activeCampus.majors.length})</span>
                                </h2>
                                {activeCampus.campus_label_ar && (
                                    <Badge variant="secondary" className="text-xs">
                                        {activeCampus.campus_label_ar}
                                    </Badge>
                                )}
                            </div>

                            <ResponsiveTable
                                items={activeCampus.majors}
                                getKey={(item) => `${item.name_ar}-${item.degree_ar}`}
                                mobileLabel={`كليات واختصاصات ${university.name_ar}`}
                                headerClassName="bg-muted/50"
                                renderMobileItem={(major) => (
                                    <div className="space-y-1">
                                        <div className="flex items-start justify-between gap-2">
                                            <p className="text-sm font-bold text-foreground">{major.name_ar}</p>
                                            {major.duration_years && (
                                                <Badge variant="outline" className="shrink-0 tabular-nums text-[11px]">
                                                    {major.duration_years} سنوات
                                                </Badge>
                                            )}
                                        </div>
                                        <p dir="ltr" className="text-start text-xs text-muted-foreground">
                                            {major.name_en}
                                        </p>
                                        <p className="text-xs text-muted-foreground">{major.degree_ar}</p>
                                    </div>
                                )}
                                desktopHeader={
                                    <TableRow>
                                        <TableHead className="text-start font-bold text-foreground">الكلية / الاختصاص</TableHead>
                                        <TableHead className="text-start font-bold text-foreground">الاسم بالإنكليزية</TableHead>
                                        <TableHead className="text-start font-bold text-foreground">الدرجة العلمية</TableHead>
                                        <TableHead className="text-start font-bold text-foreground">مدة الدراسة</TableHead>
                                    </TableRow>
                                }
                                renderDesktopRow={(major) => (
                                    <TableRow key={`${major.name_ar}-${major.degree_ar}`} className="hover:bg-muted/35">
                                        <TableCell className="font-semibold text-foreground">{major.name_ar}</TableCell>
                                        <TableCell dir="ltr" className="text-start text-xs text-muted-foreground">
                                            {major.name_en}
                                        </TableCell>
                                        <TableCell className="text-xs text-muted-foreground">{major.degree_ar}</TableCell>
                                        <TableCell className="font-mono text-xs tabular-nums text-foreground">
                                            {major.duration_years ? `${major.duration_years} سنوات` : '—'}
                                        </TableCell>
                                    </TableRow>
                                )}
                            />
                        </section>
                    )}

                    {/* Related universities in the active campus's governorate */}
                    {activeCampus &&
                        (() => {
                            const activeRelated =
                                related_by_governorate?.[activeCampus.governorate_id] ??
                                (activeCampus.governorate_id === university.campuses[0]?.governorate_id
                                    ? related
                                    : []);
                            if (activeRelated.length === 0) return null;
                            return (
                                <section
                                    aria-labelledby="related-unis-heading"
                                    className="space-y-4 border-t border-border pt-6"
                                >
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <h2
                                            id="related-unis-heading"
                                            className="font-display text-lg font-extrabold text-foreground"
                                        >
                                            جامعات أخرى في محافظة {activeCampus.governorate_ar}
                                        </h2>
                                        <Link
                                            href={`/universities?gov=${activeCampus.governorate_id}`}
                                            className="text-xs font-semibold text-primary hover:underline"
                                        >
                                            عرض الكل على الخريطة
                                        </Link>
                                    </div>
                                    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                                        {activeRelated.map((item) => (
                                            <li key={item.slug}>
                                                <Link
                                                    href={item.url}
                                                    prefetch
                                                    className="flex items-center justify-between gap-3 rounded-xl border border-border bg-card p-3.5 transition-colors hover:border-primary/40"
                                                >
                                                    <div className="flex min-w-0 items-center gap-3">
                                                        <UniversityLogo
                                                            logoUrl={item.logo_url}
                                                            nameAr={item.name_ar}
                                                            shortName={item.short_name}
                                                            sector={item.sector}
                                                            size="sm"
                                                        />
                                                        <div className="min-w-0">
                                                            <span className="block truncate text-sm font-bold text-foreground">
                                                                {item.name_ar}
                                                            </span>
                                                            <span className="block text-xs text-muted-foreground">
                                                                {SECTOR_LABELS[item.sector]} · {item.city_ar}
                                                            </span>
                                                        </div>
                                                    </div>
                                                    <ChevronLeft
                                                        className="h-4 w-4 shrink-0 text-muted-foreground"
                                                        aria-hidden="true"
                                                    />
                                                </Link>
                                            </li>
                                        ))}
                                    </ul>
                                </section>
                            );
                        })()}

                    <AttributionFooter meta={meta} />
                </PageBody>

                <DirectorySuggestionDialog
                    module="universities"
                    open={suggestOpen}
                    onOpenChange={setSuggestOpen}
                    defaultKind="edit"
                    fixedTarget={{
                        id: university.slug,
                        label: university.name_ar,
                        subtitle: activeCampus?.governorate_ar ?? null,
                    }}
                />
            </div>
        </MainLayout>
    );
}
