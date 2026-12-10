import { useEffect, useMemo, useState } from 'react';
import { Link, usePage } from '@inertiajs/react';
import {
    AlertTriangle,
    ArrowLeft,
    ArrowRight,
    Blinds,
    CalendarCheck,
    CheckCircle2,
    CloudSun,
    Droplets,
    Fence,
    Loader2,
    MapPin,
    RotateCcw,
    Share2,
    ShieldCheck,
    Sofa,
    Sparkles,
    Sprout,
    Sun,
    Trees,
} from 'lucide-react';
import MainLayout from '@/Layouts/MainLayout';
import { PageBody, PageHeader } from '@/Components/layout';
import { Button } from '@/Components/ui/button';
import { FilterChip } from '@/Components/ui/filter-chip';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/Components/ui/select';
import { GOVERNORATES, GOVERNORATES_BY_ID } from '@/Domain/geography/governorates';
import { shareOrCopy } from '@/Lib/webShare';
import { cn } from '@/Lib/utils';
import {
    CARE_LEVELS,
    CARE_LEVEL_LABELS,
    CATEGORIES,
    CATEGORY_LABELS,
    CATEGORY_LABEL_ONE,
    CLIMATE_ZONES,
    CLIMATE_ZONE_LABELS,
    SPACES,
    SPACE_LABELS,
    SUNLIGHT_LEVELS,
    SUNLIGHT_LABELS,
    imageSrcSet,
    imageUrl,
    type CareLevel,
    type Category,
    type ClimateZone,
    type GharsAdvisorProps,
    type Space,
    type SunlightLevel,
} from '@/Domain/ghars/ghars';
import {
    DEFAULT_ANSWERS,
    TIER_LABELS,
    decodeAnswersFromQuery,
    encodeAnswersToQuery,
    rankPlants,
    resolveClimateZone,
    type AdvisorAnswers,
    type PlantRecommendation,
    type RecommendationTier,
    type WaterAvailability,
} from '@/Domain/ghars/engine';
import { OriginBadge, TierBadge } from './_components/Badges';
import { PhotoCredit } from './_components/PhotoCredit';

type Phase = 'wizard' | 'analyzing' | 'results';

const TOTAL_STEPS = 5;

const SPACE_META: Record<Space, { Icon: typeof Sofa; hint: string }> = {
    indoor: { Icon: Sofa, hint: 'غرفة جلوس أو مكتب بدون شمس مباشرة' },
    window: { Icon: Blinds, hint: 'حافة نافذة مشرقة أو قرب زجاج مشمس' },
    balcony: { Icon: Fence, hint: 'شرفة منزلية بأصص وأحواض' },
    rooftop: { Icon: CloudSun, hint: 'مساحة مفتوحة تتسع لأحواض كبيرة' },
    garden: { Icon: Trees, hint: 'تربة مفتوحة في حديقة أو أرض دار' },
};

const SUNLIGHT_HINTS: Record<SunlightLevel, string> = {
    full: 'شمس ساطعة تصله معظم ساعات النهار',
    partial: 'شمس صباحية أو مسائية لطيفة فقط',
    shade: 'غرفة داخلية أو شرفة مظلّلة لا تدخلها الشمس',
};

const CARE_HINTS: Record<CareLevel, string> = {
    beginner: 'بنسى أسقي أحياناً وبفضّل نباتات صبورة',
    intermediate: 'بقدر أهتم بالري والتسميد أسبوعياً',
    advanced: 'بحب المتابعة والتقليم والتجربة اليومية',
};

const RESULT_VIEWS = [
    { id: 'all', label: 'كل النباتات (من الأفضل للأسوأ)' },
    { id: 'recommended', label: 'الأنسب فقط (55%+)' },
    { id: 'ideal', label: 'المثالية فقط (80%+)' },
] as const;

type ResultView = (typeof RESULT_VIEWS)[number]['id'];

/**
 * A shared results link carries the answers in its query. It is read from the
 * Inertia page URL, which the server and the browser both have, so the server
 * renders the same results the first browser render hydrates.
 */
function initialState(pageUrl: string): { answers: AdvisorAnswers; phase: Phase } {
    const queryStart = pageUrl.indexOf('?');
    const decoded = decodeAnswersFromQuery(queryStart === -1 ? '' : pageUrl.slice(queryStart));
    return {
        answers: decoded.answers,
        phase: decoded.hasPreset ? 'results' : 'wizard',
    };
}

function RecommendationRow({ item, rank }: { item: PlantRecommendation; rank: number }) {
    const { plant, score, tier, pros, cons, seasonStatus, seasonNoteAr } = item;

    return (
        <li className="flex flex-col gap-4 rounded-2xl border border-border/70 bg-card p-4 transition-colors hover:border-foreground/25 sm:flex-row">
            <div className="w-full shrink-0 space-y-1 sm:w-44">
                <div className="relative aspect-[4/3] w-full overflow-hidden rounded-xl bg-muted">
                    <img
                        src={imageUrl(plant.image, 500)}
                        srcSet={imageSrcSet(plant.image)}
                        sizes="(min-width: 640px) 176px, 100vw"
                        alt=""
                        width={500}
                        height={375}
                        loading={rank <= 4 ? 'eager' : 'lazy'}
                        decoding="async"
                        className="h-full w-full object-cover"
                    />
                    <span className="absolute start-2 top-2 rounded-lg bg-background/90 px-2 py-0.5 text-xs font-bold tabular-nums text-foreground shadow-sm">
                        #{rank}
                    </span>
                </div>
                <PhotoCredit image={plant.image} />
            </div>

            <div className="flex min-w-0 flex-1 flex-col gap-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-base font-bold text-foreground">
                                <Link href={`/ghars/${plant.slug}`} className="hover:text-primary hover:underline">
                                    {plant.nameAr}
                                </Link>
                            </h3>
                            <TierBadge tier={tier} />
                            <OriginBadge origin={plant.originInSyria} />
                        </div>
                        <p className="text-xs text-muted-foreground">
                            {CATEGORY_LABEL_ONE[plant.category]}
                            <span aria-hidden="true"> · </span>
                            <span className="italic" dir="ltr" lang="la">
                                {plant.scientific}
                            </span>
                        </p>
                    </div>

                    <div className="flex flex-col items-end gap-1">
                        <span className="text-lg font-extrabold tabular-nums text-foreground">{score}%</span>
                        <div
                            className="h-1.5 w-24 overflow-hidden rounded-full bg-muted"
                            role="progressbar"
                            aria-valuenow={score}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-label={`درجة ملاءمة ${plant.nameAr}`}
                        >
                            <div
                                className={
                                    tier === 'not-recommended'
                                        ? 'h-full rounded-full bg-destructive'
                                        : tier === 'challenging'
                                          ? 'h-full rounded-full bg-muted-foreground/60'
                                          : 'h-full rounded-full bg-primary'
                                }
                                style={{ width: `${score}%` }}
                            />
                        </div>
                    </div>
                </div>

                <div className="grid grid-cols-1 gap-2 text-xs leading-relaxed sm:grid-cols-2">
                    {pros.length > 0 && (
                        <ul className="space-y-1">
                            {pros.map((text) => (
                                <li key={text} className="flex items-start gap-1.5 text-foreground">
                                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
                                    <span>{text}</span>
                                </li>
                            ))}
                        </ul>
                    )}
                    {cons.length > 0 && (
                        <ul className="space-y-1">
                            {cons.map((text) => (
                                <li key={text} className="flex items-start gap-1.5 text-muted-foreground">
                                    <AlertTriangle
                                        className="mt-0.5 h-3.5 w-3.5 shrink-0 text-destructive"
                                        aria-hidden="true"
                                    />
                                    <span>{text}</span>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>

                <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-border/50 pt-2.5 text-xs">
                    <span
                        className={
                            seasonStatus === 'plant-now'
                                ? 'inline-flex items-center gap-1.5 font-medium text-primary'
                                : 'inline-flex items-center gap-1.5 text-muted-foreground'
                        }
                    >
                        <CalendarCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        {seasonNoteAr}
                    </span>
                    <Link href={`/ghars/${plant.slug}`} className="font-semibold text-primary hover:underline">
                        دليل العناية الكامل
                    </Link>
                </div>
            </div>
        </li>
    );
}

export default function GharsAdvisor({ plants, month }: GharsAdvisorProps) {
    const { url: pageUrl } = usePage();
    const [init] = useState(() => initialState(pageUrl));
    const [answers, setAnswers] = useState<AdvisorAnswers>(init.answers);
    const [phase, setPhase] = useState<Phase>(init.phase);
    const [step, setStep] = useState(1);
    const [analysisStage, setAnalysisStage] = useState(0);
    const [view, setView] = useState<ResultView>('all');

    // The server's month, so seasonal notes match between SSR and hydration.
    const currentMonth = month;
    const ranked = useMemo(() => rankPlants(plants, answers, currentMonth), [plants, answers, currentMonth]);

    const visible = useMemo(() => {
        if (view === 'ideal') return ranked.filter((r) => r.tier === 'ideal');
        if (view === 'recommended') return ranked.filter((r) => r.score >= 55);
        return ranked;
    }, [ranked, view]);

    const tierCounts = useMemo(() => {
        const counts: Record<RecommendationTier, number> = {
            ideal: 0,
            good: 0,
            challenging: 0,
            'not-recommended': 0,
        };
        for (const r of ranked) counts[r.tier]++;
        return counts;
    }, [ranked]);

    const resolvedZone = resolveClimateZone(answers);
    const governorateName = GOVERNORATES_BY_ID[answers.governorateId]?.nameAr ?? answers.governorateId;

    const analysisSteps = useMemo(
        () => [
            `قراءة مناخ ${governorateName} (${CLIMATE_ZONE_LABELS[resolvedZone]}) واحتمال الصقيع…`,
            `مطابقة مكان الزراعة «${SPACE_LABELS[answers.space]}» وعمق الأصيص المطلوب…`,
            `تقييم مستوى الإضاءة (${SUNLIGHT_LABELS[answers.sunlight]}) وتوفّر المياه…`,
            `مقارنة ${plants.length} نباتاً سورياً وترتيبها من الأفضل للأسوأ…`,
        ],
        [governorateName, resolvedZone, answers.space, answers.sunlight, plants.length],
    );

    useEffect(() => {
        if (phase !== 'analyzing') return;

        const reduced =
            typeof window !== 'undefined' &&
            window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        if (reduced) {
            setPhase('results');
            return;
        }

        setAnalysisStage(1);
        const timers = [
            window.setTimeout(() => setAnalysisStage(2), 450),
            window.setTimeout(() => setAnalysisStage(3), 900),
            window.setTimeout(() => setAnalysisStage(4), 1350),
            window.setTimeout(() => {
                setPhase('results');
                window.scrollTo({ top: 0, behavior: 'smooth' });
            }, 1900),
        ];

        return () => {
            for (const id of timers) window.clearTimeout(id);
        };
    }, [phase]);

    const toggleGoal = (cat: Category) => {
        setAnswers((prev) => ({
            ...prev,
            goals: prev.goals.includes(cat) ? prev.goals.filter((g) => g !== cat) : [...prev.goals, cat],
        }));
    };

    const startAnalysis = () => {
        setView('all');
        setPhase('analyzing');
    };

    const resetAll = () => {
        setAnswers(DEFAULT_ANSWERS);
        setStep(1);
        setView('all');
        setPhase('wizard');
    };

    const handleShare = () => {
        const query = encodeAnswersToQuery(answers);
        const url = `${window.location.origin}/ghars/advisor?${query}`;
        const topNames = ranked
            .slice(0, 3)
            .map((r) => r.plant.nameAr)
            .join('، ');
        void shareOrCopy(
            {
                title: `اقتراحات الزراعة المنزلية في ${governorateName} | غرس`,
                text: `أنسب النباتات لظروفي في ${governorateName} (${SPACE_LABELS[answers.space]}): ${topNames}`,
                url,
            },
            { successMessage: 'تم نسخ رابط نتائجك المخصّصة', failureMessage: 'تعذّرت مشاركة النتائج' },
        );
    };

    return (
        <MainLayout>
            <div dir="rtl">
                <PageHeader
                    breadcrumbs={[
                        { label: 'غرس', href: '/ghars' },
                        { label: 'محرك الزراعة المنزلية' },
                    ]}
                    title="محرك الزراعة المنزلية"
                    subtitle="أجب عن بضعة أسئلة ليحلّل المحرك بيئتك ويرتّب النباتات السورية الأنسب لك"
                    actions={
                        phase === 'results' ? (
                            <>
                                <Button variant="outline" size="sm" className="gap-1.5" onClick={handleShare}>
                                    <Share2 className="h-4 w-4" aria-hidden="true" />
                                    مشاركة نتائجي
                                </Button>
                                <Button
                                    variant="ghost"
                                    size="sm"
                                    className="gap-1.5 text-muted-foreground"
                                    onClick={resetAll}
                                >
                                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                                    إعادة من البداية
                                </Button>
                            </>
                        ) : undefined
                    }
                    divider
                />

                <PageBody className="pt-6">
                    {phase === 'wizard' && (
                        <div className="mx-auto max-w-2xl space-y-6">
                            {/* Step progress bar */}
                            <div className="space-y-2">
                                <div className="flex items-center justify-between text-xs text-muted-foreground">
                                    <span className="font-semibold text-foreground">
                                        الخطوة {step} من {TOTAL_STEPS}
                                    </span>
                                    <span>{Math.round((step / TOTAL_STEPS) * 100)}%</span>
                                </div>
                                <div
                                    className="h-2 w-full overflow-hidden rounded-full bg-muted"
                                    role="progressbar"
                                    aria-valuenow={step}
                                    aria-valuemin={1}
                                    aria-valuemax={TOTAL_STEPS}
                                    aria-label="تقدّم أسئلة محرك الزراعة"
                                >
                                    <div
                                        className="h-full rounded-full bg-primary transition-all duration-300 motion-reduce:transition-none"
                                        style={{ width: `${(step / TOTAL_STEPS) * 100}%` }}
                                    />
                                </div>
                            </div>

                            <form
                                onSubmit={(e) => {
                                    e.preventDefault();
                                    if (step < TOTAL_STEPS) setStep((s) => s + 1);
                                    else startAnalysis();
                                }}
                                className="space-y-6 rounded-2xl border border-border/70 bg-card p-6 shadow-sm"
                            >
                                {step === 1 && (
                                    <fieldset className="space-y-4">
                                        <legend className="flex items-center gap-2 text-lg font-bold text-foreground">
                                            <MapPin className="h-5 w-5 text-primary" aria-hidden="true" />
                                            وينك هلق؟
                                        </legend>
                                        <p className="text-sm text-muted-foreground">
                                            نحدّد من محافظتك درجات الحرارة الصيفية والشتوية واحتمال الصقيع في منطقتك.
                                        </p>
                                        <div>
                                            <label htmlFor="ghars-gov" className="mb-1.5 block text-xs font-medium text-muted-foreground">
                                                المحافظة
                                            </label>
                                            <Select
                                                value={answers.governorateId}
                                                onValueChange={(govId) =>
                                                    setAnswers((prev) => ({
                                                        ...prev,
                                                        governorateId: govId,
                                                        climateOverride: 'auto',
                                                    }))
                                                }
                                            >
                                                <SelectTrigger
                                                    id="ghars-gov"
                                                    className="h-11 w-full rounded-xl bg-background px-3.5 text-sm font-medium"
                                                >
                                                    <SelectValue placeholder="اختر المحافظة..." />
                                                </SelectTrigger>
                                                <SelectContent dir="rtl">
                                                    {GOVERNORATES.map((g) => (
                                                        <SelectItem key={g.id} value={g.id}>
                                                            {g.nameAr}
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </div>

                                        <div className="space-y-2 rounded-xl bg-muted/40 p-4">
                                            <p className="text-xs text-muted-foreground">
                                                المناخ المعتمد تلقائياً:{' '}
                                                <span className="font-semibold text-foreground">
                                                    {CLIMATE_ZONE_LABELS[resolvedZone]}
                                                </span>
                                            </p>
                                            <p className="text-xs text-muted-foreground">
                                                إذا كنت في منطقة جبلية عالية أو مناخ مختلف ضمن المحافظة يمكنك تعديله هنا:
                                            </p>
                                            <div className="flex flex-wrap gap-1.5 pt-1">
                                                <FilterChip
                                                    active={answers.climateOverride === 'auto'}
                                                    onClick={() => setAnswers((p) => ({ ...p, climateOverride: 'auto' }))}
                                                >
                                                    تلقائي
                                                </FilterChip>
                                                {CLIMATE_ZONES.map((zone: ClimateZone) => (
                                                    <FilterChip
                                                        key={zone}
                                                        active={answers.climateOverride === zone}
                                                        onClick={() => setAnswers((p) => ({ ...p, climateOverride: zone }))}
                                                    >
                                                        {zone === 'coastal'
                                                            ? 'ساحلي'
                                                            : zone === 'inland'
                                                              ? 'داخلي'
                                                              : zone === 'mountain'
                                                                ? 'جبلي بارد'
                                                                : 'بادية حار'}
                                                    </FilterChip>
                                                ))}
                                            </div>
                                        </div>
                                    </fieldset>
                                )}

                                {step === 2 && (
                                    <fieldset className="space-y-4">
                                        <legend className="flex items-center gap-2 text-lg font-bold text-foreground">
                                            <Sprout className="h-5 w-5 text-primary" aria-hidden="true" />
                                            وين بدك تزرع؟
                                        </legend>
                                        <p className="text-sm text-muted-foreground">
                                            المكان يحدّد حجم الجذور وعمق الأصيص المناسب وحماية النبات من الريح والشمس.
                                        </p>
                                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                                            {SPACES.map((space: Space) => {
                                                const active = answers.space === space;
                                                const { Icon, hint } = SPACE_META[space];
                                                return (
                                                    <button
                                                        key={space}
                                                        type="button"
                                                        aria-pressed={active}
                                                        onClick={() => setAnswers((p) => ({ ...p, space }))}
                                                        className={cn(
                                                            'flex items-start gap-3 rounded-xl border p-3.5 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                                            active
                                                                ? 'border-primary bg-primary/10'
                                                                : 'border-border/70 bg-background hover:border-foreground/30',
                                                        )}
                                                    >
                                                        <span
                                                            className={cn(
                                                                'mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border',
                                                                active
                                                                    ? 'border-primary/40 bg-background text-primary'
                                                                    : 'border-border/70 bg-muted/40 text-muted-foreground',
                                                            )}
                                                        >
                                                            <Icon className="h-4 w-4" aria-hidden="true" />
                                                        </span>
                                                        <span className="min-w-0">
                                                            <span className="block text-sm font-bold text-foreground">
                                                                {SPACE_LABELS[space]}
                                                            </span>
                                                            <span className="mt-0.5 block text-xs text-muted-foreground">
                                                                {hint}
                                                            </span>
                                                        </span>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </fieldset>
                                )}

                                {step === 3 && (
                                    <fieldset className="space-y-4">
                                        <legend className="flex items-center gap-2 text-lg font-bold text-foreground">
                                            <Sun className="h-5 w-5 text-primary" aria-hidden="true" />
                                            قديش بتوصل الشمس للمكان؟
                                        </legend>
                                        <p className="text-sm text-muted-foreground">
                                            الإضاءة أهم عامل لنجاح النبات؛ بعض النباتات تحترق بالشمس وبعضها لا يزهر بدونها.
                                        </p>
                                        <div className="grid grid-cols-1 gap-2.5">
                                            {SUNLIGHT_LEVELS.map((level: SunlightLevel) => {
                                                const active = answers.sunlight === level;
                                                return (
                                                    <button
                                                        key={level}
                                                        type="button"
                                                        aria-pressed={active}
                                                        onClick={() => setAnswers((p) => ({ ...p, sunlight: level }))}
                                                        className={cn(
                                                            'rounded-xl border p-4 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                                            active
                                                                ? 'border-primary bg-primary/10'
                                                                : 'border-border/70 bg-background hover:border-foreground/30',
                                                        )}
                                                    >
                                                        <span className="block text-sm font-bold text-foreground">
                                                            {SUNLIGHT_LABELS[level]}
                                                        </span>
                                                        <span className="mt-0.5 block text-xs text-muted-foreground">
                                                            {SUNLIGHT_HINTS[level]}
                                                        </span>
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </fieldset>
                                )}

                                {step === 4 && (
                                    <fieldset className="space-y-4">
                                        <legend className="text-lg font-bold text-foreground">
                                            شو مستهدف تزرع؟
                                        </legend>
                                        <p className="text-sm text-muted-foreground">
                                            اختر فئة واحدة أو أكثر، أو اترك «الكل» لنرشّح لك الأفضل من كل الأنواع.
                                        </p>
                                        <div className="flex flex-wrap gap-2">
                                            <FilterChip
                                                active={answers.goals.length === 0}
                                                onClick={() => setAnswers((p) => ({ ...p, goals: [] }))}
                                            >
                                                كل الفئات (اقترح الأفضل)
                                            </FilterChip>
                                            {CATEGORIES.map((cat: Category) => (
                                                <FilterChip
                                                    key={cat}
                                                    active={answers.goals.includes(cat)}
                                                    onClick={() => toggleGoal(cat)}
                                                >
                                                    {CATEGORY_LABELS[cat]}
                                                </FilterChip>
                                            ))}
                                        </div>
                                    </fieldset>
                                )}

                                {step === 5 && (
                                    <fieldset className="space-y-5">
                                        <legend className="flex items-center gap-2 text-lg font-bold text-foreground">
                                            <Droplets className="h-5 w-5 text-primary" aria-hidden="true" />
                                            أسلوب معيشتك والماء والأمان
                                        </legend>

                                        <div className="space-y-2">
                                            <p className="text-xs font-semibold text-muted-foreground">
                                                وقتك وخبرتك بالزراعة
                                            </p>
                                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                                                {CARE_LEVELS.map((level) => {
                                                    const active = answers.careLevel === level;
                                                    return (
                                                        <button
                                                            key={level}
                                                            type="button"
                                                            aria-pressed={active}
                                                            onClick={() => setAnswers((p) => ({ ...p, careLevel: level }))}
                                                            className={cn(
                                                                'rounded-xl border p-3 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                                                active
                                                                    ? 'border-primary bg-primary/10'
                                                                    : 'border-border/70 bg-background hover:border-foreground/30',
                                                            )}
                                                        >
                                                            <span className="block text-sm font-bold text-foreground">
                                                                {CARE_LEVEL_LABELS[level]}
                                                            </span>
                                                            <span className="mt-1 block text-xs text-muted-foreground">
                                                                {CARE_HINTS[level]}
                                                            </span>
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </div>

                                        <div className="space-y-2 border-t border-border/50 pt-4">
                                            <p className="text-xs font-semibold text-muted-foreground">توفّر المياه للري</p>
                                            <div className="flex flex-wrap gap-2">
                                                {(['moderate', 'scarce'] as WaterAvailability[]).map((w) => (
                                                    <FilterChip
                                                        key={w}
                                                        active={answers.waterAvailability === w}
                                                        onClick={() => setAnswers((p) => ({ ...p, waterAvailability: w }))}
                                                    >
                                                        {w === 'scarce' ? 'شحيح / مقنّن' : 'متوفّر باعتدال'}
                                                    </FilterChip>
                                                ))}
                                            </div>
                                        </div>

                                        <div className="border-t border-border/50 pt-4">
                                            <label className="flex cursor-pointer items-start gap-2.5 text-sm text-foreground">
                                                <input
                                                    type="checkbox"
                                                    checked={answers.hasKidsOrPets}
                                                    onChange={(e) =>
                                                        setAnswers((p) => ({ ...p, hasKidsOrPets: e.target.checked }))
                                                    }
                                                    className="mt-1 h-4 w-4 rounded border-input accent-primary"
                                                />
                                                <span className="space-y-0.5">
                                                    <span className="flex items-center gap-1.5 font-semibold">
                                                        <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
                                                        يوجد أطفال صغار أو حيوانات أليفة في البيت
                                                    </span>
                                                    <span className="block text-xs text-muted-foreground">
                                                        نُخفض ترتيب النباتات السامة أو الشوكية ونعرض لك تنبيهاً واضحاً
                                                    </span>
                                                </span>
                                            </label>
                                        </div>
                                    </fieldset>
                                )}

                                <div className="flex items-center justify-between gap-3 border-t border-border/60 pt-4">
                                    <Button
                                        type="button"
                                        variant="outline"
                                        disabled={step === 1}
                                        onClick={() => setStep((s) => Math.max(1, s - 1))}
                                        className="gap-1.5"
                                    >
                                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                                        السابق
                                    </Button>

                                    {step < TOTAL_STEPS ? (
                                        <Button type="submit" className="gap-1.5">
                                            التالي
                                            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                                        </Button>
                                    ) : (
                                        <Button type="submit" className="gap-2">
                                            <Sparkles className="h-4 w-4" aria-hidden="true" />
                                            تحليل الظروف واقتراح النباتات
                                        </Button>
                                    )}
                                </div>
                            </form>
                        </div>
                    )}

                    {phase === 'analyzing' && (
                        <section
                            aria-label="جاري تحليل ظروف الزراعة"
                            className="mx-auto max-w-xl rounded-2xl border border-primary/25 bg-card p-7 shadow-sm"
                        >
                            <div className="flex items-center gap-3">
                                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                                    <Sparkles className="h-5 w-5 animate-pulse motion-reduce:animate-none" aria-hidden="true" />
                                </span>
                                <div>
                                    <h2 className="text-lg font-bold text-foreground">جاري تحليل بيئتك المنزلية…</h2>
                                    <p className="text-xs text-muted-foreground">
                                        نطابق إجاباتك مع قاعدة بيانات غرس ({plants.length} نباتاً)
                                    </p>
                                </div>
                            </div>

                            <ul className="mt-6 space-y-3">
                                {analysisSteps.map((label, idx) => {
                                    const done = analysisStage > idx + 1;
                                    const active = analysisStage === idx + 1;
                                    return (
                                        <li
                                            key={label}
                                            className={cn(
                                                'flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-sm transition-colors',
                                                done || active
                                                    ? 'border-border/70 bg-muted/30 text-foreground'
                                                    : 'border-transparent text-muted-foreground',
                                            )}
                                        >
                                            {done ? (
                                                <CheckCircle2
                                                    className="h-4 w-4 shrink-0 text-primary"
                                                    aria-hidden="true"
                                                />
                                            ) : active ? (
                                                <Loader2
                                                    className="h-4 w-4 shrink-0 animate-spin text-primary motion-reduce:animate-none"
                                                    aria-hidden="true"
                                                />
                                            ) : (
                                                <span
                                                    className="h-2 w-2 shrink-0 rounded-full bg-muted-foreground/40"
                                                    aria-hidden="true"
                                                />
                                            )}
                                            <span className={done ? 'font-medium text-foreground' : 'text-muted-foreground'}>
                                                {label}
                                            </span>
                                        </li>
                                    );
                                })}
                            </ul>

                            <div className="mt-5 flex justify-end">
                                <Button variant="ghost" size="sm" onClick={() => setPhase('results')}>
                                    عرض النتائج فوراً
                                </Button>
                            </div>
                        </section>
                    )}

                    {phase === 'results' && (
                        <section aria-labelledby="advisor-results-heading" className="space-y-6">
                            {/* Summary of chosen answers + quick edit */}
                            <div className="flex flex-col gap-4 rounded-2xl border border-primary/25 bg-primary/5 p-5 sm:flex-row sm:items-center sm:justify-between">
                                <div className="space-y-2">
                                    <h2 id="advisor-results-heading" className="text-lg font-bold text-foreground">
                                        نتائج التحليل لظروفك في {governorateName}
                                    </h2>
                                    <div className="flex flex-wrap gap-1.5 text-xs">
                                        <span className="rounded-full border border-border bg-background px-2.5 py-1 text-foreground">
                                            {CLIMATE_ZONE_LABELS[resolvedZone]}
                                        </span>
                                        <span className="rounded-full border border-border bg-background px-2.5 py-1 text-foreground">
                                            {SPACE_LABELS[answers.space]}
                                        </span>
                                        <span className="rounded-full border border-border bg-background px-2.5 py-1 text-foreground">
                                            {SUNLIGHT_LABELS[answers.sunlight]}
                                        </span>
                                        <span className="rounded-full border border-border bg-background px-2.5 py-1 text-foreground">
                                            {answers.waterAvailability === 'scarce' ? 'ماء شحيح' : 'ماء معتدل'}
                                        </span>
                                        {answers.hasKidsOrPets && (
                                            <span className="rounded-full border border-primary/40 bg-background px-2.5 py-1 text-primary">
                                                تصفية أمان للأطفال والحيوانات
                                            </span>
                                        )}
                                    </div>
                                </div>
                                <Button
                                    variant="outline"
                                    size="sm"
                                    className="shrink-0"
                                    onClick={() => {
                                        setStep(1);
                                        setPhase('wizard');
                                    }}
                                >
                                    تعديل إجاباتي
                                </Button>
                            </div>

                            <div className="space-y-3 rounded-2xl border border-border/70 bg-card p-5">
                                <div className="flex flex-wrap items-baseline justify-between gap-2">
                                    <p className="text-sm font-semibold text-foreground">ملخّص الملاءمة</p>
                                    <span
                                        className="text-xs tabular-nums text-muted-foreground"
                                        role="status"
                                        aria-live="polite"
                                    >
                                        عرض {visible.length} من {ranked.length} نباتاً
                                    </span>
                                </div>

                                <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                                    {(['ideal', 'good', 'challenging', 'not-recommended'] as RecommendationTier[]).map(
                                        (tier) => (
                                            <div key={tier} className="rounded-xl bg-muted/40 px-3 py-2.5">
                                                <dt className="text-xs text-muted-foreground">{TIER_LABELS[tier]}</dt>
                                                <dd className="mt-0.5 text-lg font-bold tabular-nums text-foreground">
                                                    {tierCounts[tier]}
                                                </dd>
                                            </div>
                                        ),
                                    )}
                                </dl>

                                <div className="flex flex-wrap gap-1.5 pt-1">
                                    {RESULT_VIEWS.map((opt) => (
                                        <FilterChip
                                            key={opt.id}
                                            active={view === opt.id}
                                            onClick={() => setView(opt.id)}
                                        >
                                            {opt.label}
                                        </FilterChip>
                                    ))}
                                </div>
                            </div>

                            {visible.length === 0 ? (
                                <div className="rounded-2xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
                                    <p>
                                        لا يوجد نبات وصل لهذه العتبة في ظروفك الحالية. اعرض كل النباتات لترى أقرب
                                        الخيارات الممكنة.
                                    </p>
                                    <Button variant="outline" size="sm" className="mt-4" onClick={() => setView('all')}>
                                        عرض كل النباتات مرتّبة
                                    </Button>
                                </div>
                            ) : (
                                <ol className="space-y-3">
                                    {visible.map((item) => {
                                        const overallRank = ranked.findIndex((r) => r.plant.slug === item.plant.slug) + 1;
                                        return <RecommendationRow key={item.plant.slug} item={item} rank={overallRank} />;
                                    })}
                                </ol>
                            )}
                        </section>
                    )}
                </PageBody>
            </div>
        </MainLayout>
    );
}
