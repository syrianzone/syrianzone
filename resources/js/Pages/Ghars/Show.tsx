import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from '@inertiajs/react';
import {
    AlertTriangle,
    CalendarDays,
    Compass,
    ExternalLink,
    Flag,
    ListChecks,
    Share2,
    ShieldAlert,
} from 'lucide-react';
import MainLayout from '@/Layouts/MainLayout';
import { PageBody, PageHeader } from '@/Components/layout';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/Components/ui/card';
import { GOVERNORATES_BY_ID } from '@/Domain/geography/governorates';
import { SYRIAN_MONTHS_AR } from '@/Lib/syrian-date';
import {
    CATEGORY_LABEL_ONE,
    CLIMATE_ZONE_LABELS,
    DROUGHT_LABELS,
    LIFESPAN_LABELS,
    SUNLIGHT_LABELS,
    WATER_LABELS,
    correctionUrl,
    formatReviewDate,
    imageSourceUrl,
    imageSrcSet,
    imageUrl,
    sharePlant,
    type CitedText,
    type GharsShowProps,
} from '@/Domain/ghars/ghars';
import { CareLevelBadge, OriginBadge } from './_components/Badges';
import { PlantCard } from './_components/PlantCard';
import { SpaceIcons } from './_components/SpaceIcons';

const HERO_SIZES = '(min-width: 1152px) 760px, (min-width: 1024px) 65vw, 100vw';

function Cites({ sources }: { sources: number[] }) {
    return (
        <span className="whitespace-nowrap">
            {sources.map((index) => (
                <sup key={index} className="ms-0.5">
                    <a
                        href={`#src-${index + 1}`}
                        className="font-mono text-[10px] font-semibold text-primary hover:underline"
                        aria-label={`المصدر ${index + 1}`}
                    >
                        [{index + 1}]
                    </a>
                </sup>
            ))}
        </span>
    );
}

function CitedList({ items }: { items: CitedText[] }) {
    return (
        <ul className="space-y-3">
            {items.map((item) => (
                <li key={item.text} className="flex gap-3 text-sm leading-relaxed text-foreground">
                    <span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-primary/60" />
                    <span>
                        {item.text}
                        <Cites sources={item.sources} />
                    </span>
                </li>
            ))}
        </ul>
    );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="space-y-1 border-b border-border/50 py-2.5 last:border-b-0">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="text-sm text-foreground">{children}</dd>
        </div>
    );
}

const STICKY_TOP_OFFSET = 80;
const STICKY_BOTTOM_OFFSET = 24;

export default function GharsShow({ plant: p, related }: GharsShowProps) {
    const partnerSources = p.sources.filter((s) => Boolean(s.partner));
    const asideRef = useRef<HTMLElement>(null);
    const [stickyTop, setStickyTop] = useState(STICKY_TOP_OFFSET);

    useEffect(() => {
        const el = asideRef.current;
        if (!el) return;

        let lastScrollY = window.scrollY;
        let currentTop = STICKY_TOP_OFFSET;

        const update = () => {
            if (window.innerWidth < 1024) {
                currentTop = STICKY_TOP_OFFSET;
                setStickyTop(STICKY_TOP_OFFSET);
                return;
            }

            const vh = window.innerHeight;
            const asideHeight = el.offsetHeight;
            const maxTop = STICKY_TOP_OFFSET;
            const minTop = vh - asideHeight - STICKY_BOTTOM_OFFSET;

            if (minTop >= maxTop) {
                currentTop = maxTop;
                setStickyTop(maxTop);
                lastScrollY = window.scrollY;
                return;
            }

            const y = window.scrollY;
            const delta = y - lastScrollY;
            lastScrollY = y;

            if (delta > 0) {
                const rect = el.getBoundingClientRect();
                if (rect.top <= maxTop + 1) {
                    currentTop = Math.max(minTop, currentTop - delta);
                }
            } else if (delta < 0) {
                const rect = el.getBoundingClientRect();
                if (rect.bottom >= vh - STICKY_BOTTOM_OFFSET - 1) {
                    currentTop = Math.min(maxTop, currentTop - delta);
                }
            }

            currentTop = Math.max(minTop, Math.min(maxTop, currentTop));
            setStickyTop(currentTop);
        };

        const observer = new ResizeObserver(update);
        observer.observe(el);
        window.addEventListener('scroll', update, { passive: true });
        window.addEventListener('resize', update, { passive: true });

        return () => {
            observer.disconnect();
            window.removeEventListener('scroll', update);
            window.removeEventListener('resize', update);
        };
    }, [p.slug]);

    return (
        <MainLayout>
            <div dir="rtl">
                <PageHeader
                    breadcrumbs={[
                        { label: 'غرس', href: '/ghars' },
                        { label: p.nameAr },
                    ]}
                    title={p.nameAr}
                    subtitle={
                        <div className="space-y-1">
                            <p>
                                <span className="italic" dir="ltr" lang="la">
                                    {p.scientific}
                                </span>
                                <span aria-hidden="true"> · </span>
                                <span dir="ltr" lang="en">
                                    {p.nameEn}
                                </span>
                            </p>
                            {p.altNamesAr.length > 0 && <p>يُعرف أيضاً باسم: {p.altNamesAr.join('، ')}</p>}
                        </div>
                    }
                    meta={
                        <>
                            <Badge variant="secondary">{CATEGORY_LABEL_ONE[p.category]}</Badge>
                            <OriginBadge origin={p.originInSyria} />
                            <CareLevelBadge level={p.care.careLevel} />
                        </>
                    }
                    actions={
                        <>
                            <Button variant="outline" size="sm" className="gap-1.5" onClick={() => void sharePlant(p)}>
                                <Share2 className="h-4 w-4" aria-hidden="true" />
                                مشاركة
                            </Button>
                            <Button variant="ghost" size="sm" asChild className="gap-1.5 text-muted-foreground">
                                <a href={correctionUrl(p)} target="_blank" rel="noopener noreferrer">
                                    <Flag className="h-4 w-4" aria-hidden="true" />
                                    أبلغ عن خطأ
                                    <span className="sr-only">(يفتح في نافذة جديدة)</span>
                                </a>
                            </Button>
                        </>
                    }
                    divider
                />

                <PageBody className="space-y-8 pt-6">
                    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_21rem]">
                        <div className="space-y-6">
                            <section aria-label="نبذة عن النبات" className="space-y-4">
                                <figure className="overflow-hidden rounded-2xl border border-border/70 bg-muted">
                                    <img
                                        src={imageUrl(p.image, 960)}
                                        srcSet={imageSrcSet(p.image)}
                                        sizes={HERO_SIZES}
                                        alt={p.image.captionAr}
                                        width={960}
                                        height={720}
                                        fetchPriority="high"
                                        decoding="async"
                                        className="aspect-[4/3] h-auto w-full object-cover"
                                    />
                                    <figcaption className="space-y-0.5 bg-card px-4 py-3 text-xs text-muted-foreground">
                                        <p className="text-foreground">{p.image.captionAr}</p>
                                        <p>
                                            تصوير{' '}
                                            <a
                                                href={imageSourceUrl(p.image)}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="underline decoration-dotted underline-offset-2 hover:text-foreground"
                                            >
                                                <bdi>{p.image.author}</bdi>
                                                <span className="sr-only">
                                                    {' '}
                                                    (صفحة الصورة على ويكيميديا كومنز، تفتح في نافذة جديدة)
                                                </span>
                                            </a>
                                            {' · '}
                                            {p.image.licenseUrl ? (
                                                <a
                                                    href={p.image.licenseUrl}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="underline decoration-dotted underline-offset-2 hover:text-foreground"
                                                    dir="ltr"
                                                >
                                                    {p.image.license}
                                                </a>
                                            ) : (
                                                'ملكية عامة'
                                            )}
                                        </p>
                                    </figcaption>
                                </figure>

                                <div className="space-y-3">
                                    <p className="text-base leading-loose text-foreground">
                                        {p.summaryAr}
                                        <Cites sources={p.summarySources} />
                                    </p>
                                    {p.syriaNoteAr && (
                                        <p className="rounded-xl bg-muted/40 px-4 py-3 text-sm leading-relaxed text-foreground">
                                            <span className="font-semibold">في سوريا: </span>
                                            {p.syriaNoteAr}
                                        </p>
                                    )}
                                    {!p.care.petAndChildSafe && p.care.toxicityNoteAr && (
                                        <div
                                            role="note"
                                            className="flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm leading-relaxed text-foreground"
                                        >
                                            <ShieldAlert
                                                className="mt-0.5 h-5 w-5 shrink-0 text-destructive"
                                                aria-hidden="true"
                                            />
                                            <div>
                                                <span className="font-bold text-destructive">تنبيه أمان منزلي: </span>
                                                {p.care.toxicityNoteAr}
                                            </div>
                                        </div>
                                    )}
                                </div>
                            </section>

                            <Card className="border-border/70">
                                <CardHeader className="pb-3">
                                    <CardTitle className="flex items-center gap-2 text-lg font-bold">
                                        <CalendarDays className="h-5 w-5 text-primary" aria-hidden="true" />
                                        <h2>تقويم الغرس والإزهار في سوريا</h2>
                                    </CardTitle>
                                </CardHeader>
                                <CardContent className="space-y-3">
                                    <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
                                        {SYRIAN_MONTHS_AR.map((monthName, idx) => {
                                            const m = idx + 1;
                                            const plantable = p.care.plantingMonths.includes(m);
                                            const active = p.care.bloomOrHarvestMonths.includes(m);
                                            return (
                                                <div
                                                    key={monthName}
                                                    className={
                                                        plantable
                                                            ? 'rounded-xl border border-primary/40 bg-primary/10 px-2.5 py-2 text-center'
                                                            : active
                                                              ? 'rounded-xl border border-border bg-muted/40 px-2.5 py-2 text-center'
                                                              : 'rounded-xl border border-border/50 bg-muted/25 px-2.5 py-2 text-center'
                                                    }
                                                >
                                                    <p className="text-xs font-semibold text-foreground">{monthName}</p>
                                                    <p className="mt-1 text-[11px] text-muted-foreground">
                                                        {plantable && active
                                                            ? 'غرس وقطف'
                                                            : plantable
                                                              ? 'موسم غرس'
                                                              : active
                                                                ? 'نمو / إزهار'
                                                                : 'سكون'}
                                                    </p>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </CardContent>
                            </Card>

                            <Card className="border-border/70">
                                <CardHeader className="pb-3">
                                    <CardTitle className="flex items-center gap-2 text-lg font-bold">
                                        <ListChecks className="h-5 w-5 text-primary" aria-hidden="true" />
                                        <h2>إرشادات الزراعة والعناية</h2>
                                    </CardTitle>
                                </CardHeader>
                                <CardContent>
                                    <CitedList items={p.careTipsAr} />
                                </CardContent>
                            </Card>

                            {p.commonMistakesAr.length > 0 && (
                                <Card className="border-border/70">
                                    <CardHeader className="pb-3">
                                        <CardTitle className="flex items-center gap-2 text-lg font-bold">
                                            <AlertTriangle className="h-5 w-5 text-destructive" aria-hidden="true" />
                                            <h2>أخطاء شائعة تجنّبها</h2>
                                        </CardTitle>
                                    </CardHeader>
                                    <CardContent>
                                        <CitedList items={p.commonMistakesAr} />
                                    </CardContent>
                                </Card>
                            )}

                            <section aria-labelledby="ghars-plant-sources" className="rounded-2xl border border-border/70 bg-card p-6">
                                <h2 id="ghars-plant-sources" className="text-lg font-bold text-foreground">
                                    المصادر وحقوق التوثيق
                                </h2>
                                <ol className="mt-3 space-y-2.5 text-sm">
                                    {p.sources.map((src, index) => (
                                        <li key={src.url + index} id={`src-${index + 1}`} className="flex scroll-mt-24 gap-2">
                                            <span className="font-mono text-xs font-semibold text-muted-foreground">
                                                [{index + 1}]
                                            </span>
                                            <a
                                                href={src.url}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex min-w-0 items-start gap-1 text-foreground underline decoration-dotted underline-offset-4 hover:text-primary"
                                            >
                                                <span dir="ltr" className="break-words text-start">
                                                    {src.title}
                                                </span>
                                                <ExternalLink className="mt-1 h-3.5 w-3.5 shrink-0 opacity-70" aria-hidden="true" />
                                                <span className="sr-only">(يفتح في نافذة جديدة)</span>
                                            </a>
                                        </li>
                                    ))}
                                </ol>
                                {partnerSources.length > 0 && (
                                    <p className="mt-3 text-xs text-muted-foreground">
                                        تتضمّن هذه الصفحة بيانات موثّقة بالتعاون مع شركاء المعرفة المذكورين في المصادر أعلاه مع
                                        حفظ كامل حقوق النشر لهم.
                                    </p>
                                )}
                                <p className="mt-4 text-xs text-muted-foreground">
                                    آخر مراجعة لهذه الصفحة مقابل مصادرها:{' '}
                                    <time dateTime={p.lastReviewed}>{formatReviewDate(p.lastReviewed)}</time>
                                </p>
                            </section>
                        </div>

                        <aside ref={asideRef} style={{ top: stickyTop }} className="space-y-5 lg:sticky">
                            <Card className="border-border/70">
                                <CardHeader className="pb-1">
                                    <CardTitle className="text-base font-bold">
                                        <h2>بطاقة النبات</h2>
                                    </CardTitle>
                                </CardHeader>
                                <CardContent>
                                    <dl>
                                        <Row label="الاسم العلمي">
                                            <span className="italic" dir="ltr" lang="la">
                                                {p.scientific}
                                            </span>
                                        </Row>
                                        <Row label="الفصيلة النباتية">
                                            <span dir="ltr" lang="la">
                                                {p.family}
                                            </span>
                                        </Row>
                                        <Row label="الأصل في سوريا">
                                            <OriginBadge origin={p.originInSyria} />
                                        </Row>
                                        <Row label="أماكن الزراعة المناسبة">
                                            <SpaceIcons spaces={p.care.spaces} />
                                        </Row>
                                        <Row label="الإضاءة والشمس">
                                            {p.care.sunlight.map((s) => SUNLIGHT_LABELS[s]).join(' · ')}
                                        </Row>
                                        <Row label="حاجة الماء">{WATER_LABELS[p.care.waterNeed]}</Row>
                                        <Row label="تحمّل الجفاف">{DROUGHT_LABELS[p.climate.droughtTolerance]}</Row>
                                        <Row label="النطاق الحراري الملائم">
                                            <span className="tabular-nums">
                                                {p.climate.tempOptimalMinC}–{p.climate.tempOptimalMaxC} م° (يتحمّل من{' '}
                                                {p.climate.tempMinC} إلى {p.climate.tempMaxC} م°)
                                            </span>
                                        </Row>
                                        <Row label="تحمّل الصقيع">{p.climate.frostTolerant ? 'يتحمّل الصقيع الخفيف' : 'حسّاس للصقيع'}</Row>
                                        <Row label="الأصص والحاويات">
                                            {p.care.potFriendly
                                                ? p.care.minPotDepthCm
                                                    ? `ينجح في الأصيص (عمق ${p.care.minPotDepthCm} سم فأكثر)`
                                                    : 'ينجح في الأصص'
                                                : 'يفضّل الأرض المفتوحة'}
                                        </Row>
                                        <Row label="دورة الحياة">{LIFESPAN_LABELS[p.care.lifespan]}</Row>
                                        <Row label="النطاقات المناخية">
                                            {p.climateZones.map((z) => CLIMATE_ZONE_LABELS[z]).join('، ')}
                                        </Row>
                                        {p.governorates.length > 0 && (
                                            <Row label="محافظات ينجح فيها">
                                                <ul className="flex flex-wrap gap-1.5">
                                                    {p.governorates.map((id) => (
                                                        <li key={id}>
                                                            <Link
                                                                href={`/governorates/${id}`}
                                                                className="inline-flex rounded-full bg-muted/60 px-2.5 py-0.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                                                            >
                                                                {GOVERNORATES_BY_ID[id]?.nameAr ?? id}
                                                            </Link>
                                                        </li>
                                                    ))}
                                                </ul>
                                            </Row>
                                        )}
                                    </dl>
                                </CardContent>
                            </Card>

                            <div className="rounded-2xl border border-primary/25 bg-primary/5 p-4 text-sm">
                                <p className="font-bold text-foreground">هل يناسب بيتك ومحافظتك؟</p>
                                <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                                    تحقّق من ملاءمة {p.nameAr} وقارنه بباقي النباتات السورية عبر محرك الزراعة المنزلية.
                                </p>
                                <Button asChild size="sm" className="mt-3 w-full gap-1.5">
                                    <Link href={`/ghars/advisor?goals=${p.category}`} prefetch>
                                        <Compass className="h-4 w-4" aria-hidden="true" />
                                        افحص ملاءمته لبيتي
                                    </Link>
                                </Button>
                            </div>
                        </aside>
                    </div>

                    {related.length > 0 && (
                        <section aria-labelledby="ghars-related" className="mt-12">
                            <div className="mb-4 flex items-baseline justify-between gap-4">
                                <h2 id="ghars-related" className="text-lg font-bold text-foreground">
                                    نباتات أخرى في دليل غرس
                                </h2>
                                <Link href="/ghars" prefetch className="text-sm text-primary hover:underline">
                                    كل النباتات
                                </Link>
                            </div>
                            <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                                {related.map((o) => (
                                    <PlantCard key={o.slug} plant={o} />
                                ))}
                            </ul>
                        </section>
                    )}
                </PageBody>
            </div>
        </MainLayout>
    );
}
