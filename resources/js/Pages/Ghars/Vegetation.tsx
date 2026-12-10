import { useMemo, useState } from 'react';
import { Link } from '@inertiajs/react';
import {
    Activity,
    AlertTriangle,
    ArrowLeftRight,
    ExternalLink,
    Flame,
    History,
    Info,
    Layers,
    MapPin,
    Sprout,
    TreePine,
} from 'lucide-react';
import MainLayout from '@/Layouts/MainLayout';
import { PageBody, PageHeader } from '@/Components/layout';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import { FilterChip } from '@/Components/ui/filter-chip';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/Components/ui/select';
import { useTabList } from '@/Lib/useTabList';
import {
    VEGETATION_CONDITION_LEVELS,
    VEGETATION_CONDITION_META,
    formatReviewDate,
    type GharsVegetationProps,
} from '@/Domain/ghars/ghars';
import { VegetationMap, type PixelInspection } from './_components/VegetationMap';

type TabId = 'distribution' | 'condition' | 'historical';
const TAB_IDS: readonly TabId[] = ['distribution', 'condition', 'historical'];

const FOREST_CLASS_IDS = ['1', '2', '5'] as const;

function formatKm2(value: number): string {
    return value.toLocaleString('en-US', { maximumFractionDigits: value >= 100 ? 0 : 1 });
}

function formatPct(value: number): string {
    return `${value.toLocaleString('en-US', { maximumFractionDigits: 1 })}%`;
}

function forestAreaKm2(classes: Record<string, number>): number {
    return FOREST_CLASS_IDS.reduce((sum, id) => sum + (classes[id] ?? 0), 0);
}

export default function Vegetation({ vegetation, svgMap, rasterBox }: GharsVegetationProps) {
    const [activeTab, setActiveTab] = useState<TabId>('distribution');
    const [activeClasses, setActiveClasses] = useState<Set<number>>(
        () => new Set(vegetation.landCover.classes.map((c) => c.id)),
    );
    const [selectedGovId, setSelectedGovId] = useState<string>('latakia');
    const [compareGovId, setCompareGovId] = useState<string>('hama');
    const [inspectedPixel, setInspectedPixel] = useState<PixelInspection | null>(null);
    const [gridReady, setGridReady] = useState(false);

    const tabs = useTabList({
        ids: TAB_IDS,
        active: activeTab,
        onChange: setActiveTab,
        dir: 'rtl',
    });

    const govNameMap = useMemo(() => {
        const map = new Map<string, string>();
        for (const s of svgMap.shapes) {
            map.set(s.id, s.name_ar);
        }
        return map;
    }, [svgMap.shapes]);

    const selectedGovName = govNameMap.get(selectedGovId) ?? selectedGovId;
    const compareGovName = govNameMap.get(compareGovId) ?? compareGovId;

    const nationalForestKm2 = useMemo(
        () => forestAreaKm2(vegetation.landCover.national.classes),
        [vegetation.landCover.national.classes],
    );
    const nationalOrchardKm2 = vegetation.landCover.national.classes['6'] ?? 0;
    const nationalCroplandKm2 =
        (vegetation.landCover.national.classes['7'] ?? 0) +
        (vegetation.landCover.national.classes['8'] ?? 0);

    const govForestRanking = useMemo(() => {
        return svgMap.shapes
            .map((s) => {
                const gov = vegetation.landCover.governorates[s.id];
                const total = gov?.totalKm2 ?? 0;
                const forest = gov ? forestAreaKm2(gov.classes) : 0;
                const pct = total > 0 ? (forest / total) * 100 : 0;
                return {
                    id: s.id,
                    nameAr: s.name_ar,
                    totalKm2: total,
                    forestKm2: forest,
                    forestPct: pct,
                };
            })
            .sort((a, b) => b.forestKm2 - a.forestKm2);
    }, [svgMap.shapes, vegetation.landCover.governorates]);

    const maxGovForestKm2 = govForestRanking[0]?.forestKm2 || 1;

    const toggleClass = (id: number) => {
        setActiveClasses((prev) => {
            const next = new Set(prev);
            if (next.has(id)) {
                next.delete(id);
            } else {
                next.add(id);
            }
            return next;
        });
    };

    const selectAllClasses = () =>
        setActiveClasses(new Set(vegetation.landCover.classes.map((c) => c.id)));
    const selectVegetationOnly = () => setActiveClasses(new Set([1, 2, 3, 4, 5, 6, 7, 8]));

    const selectedGovLc = vegetation.landCover.governorates[selectedGovId];
    const compareGovLc = vegetation.landCover.governorates[compareGovId];
    const selectedGovCond = vegetation.currentCondition.governorates[selectedGovId];
    const selectedGovCondMeta = selectedGovCond
        ? VEGETATION_CONDITION_META[selectedGovCond.level]
        : null;

    const conditionCounts = useMemo(() => {
        const counts: Record<string, number> = {};
        for (const lvl of VEGETATION_CONDITION_LEVELS) counts[lvl] = 0;
        for (const entry of Object.values(vegetation.currentCondition.governorates)) {
            counts[entry.level] = (counts[entry.level] ?? 0) + 1;
        }
        return counts;
    }, [vegetation.currentCondition.governorates]);

    return (
        <MainLayout>
            <div dir="rtl">
                <PageHeader
                    title="الغطاء النباتي في سوريا"
                    subtitle="التوزع الجغرافي، الحالة الراهنة، والتغير التاريخي من بيانات الأقمار الصناعية"
                    description="مرصد توعوي يجمع خريطة الغطاء الأرضي بدقة 10 أمتار (FAO 2024)، ورصد الإجهاد النباتي والجفاف كل عشرة أيام (FAO GIEWS ASIS)، وسجل خسارة الغطاء الشجري والتغيرات الزراعية (2001–2025)."
                    breadcrumbs={[
                        { label: 'غرس', href: '/ghars' },
                        { label: 'الغطاء النباتي في سوريا' },
                    ]}
                    divider
                />

                <PageBody className="space-y-6 pt-6">
                    {/* Summary KPI strip */}
                    <section
                        aria-label="ملخص مؤشرات الغطاء النباتي"
                        className="rounded-2xl border border-border/70 bg-card p-5"
                    >
                        <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
                            <div>
                                <dt className="text-muted-foreground">إجمالي الغابات (2024)</dt>
                                <dd className="mt-1 text-2xl font-bold tabular-nums text-foreground">
                                    {formatKm2(nationalForestKm2)}{' '}
                                    <span className="text-xs font-medium text-muted-foreground">كم²</span>
                                </dd>
                            </div>
                            <div>
                                <dt className="text-muted-foreground">البساتين والأشجار المثمرة</dt>
                                <dd className="mt-1 text-2xl font-bold tabular-nums text-foreground">
                                    {formatKm2(nationalOrchardKm2)}{' '}
                                    <span className="text-xs font-medium text-muted-foreground">كم²</span>
                                </dd>
                            </div>
                            <div>
                                <dt className="text-muted-foreground">الأراضي الزراعية (بعلي ومروي)</dt>
                                <dd className="mt-1 text-2xl font-bold tabular-nums text-foreground">
                                    {formatKm2(nationalCroplandKm2)}{' '}
                                    <span className="text-xs font-medium text-muted-foreground">كم²</span>
                                </dd>
                            </div>
                            <div>
                                <dt className="text-muted-foreground">خسارة الغطاء الشجري (2001–2025)</dt>
                                <dd className="mt-1 text-2xl font-bold tabular-nums text-foreground">
                                    {formatKm2(vegetation.historical.treeCoverLoss.totalKm2)}{' '}
                                    <span className="text-xs font-medium text-muted-foreground">كم²</span>
                                </dd>
                            </div>
                        </dl>
                    </section>

                    {/* Three-section tabs */}
                    <div
                        {...tabs.tabListProps}
                        aria-label="أقسام الغطاء النباتي في سوريا"
                        className="flex flex-wrap gap-2 rounded-2xl border border-border/70 bg-muted/30 p-1.5"
                    >
                        <button
                            {...tabs.tabProps('distribution')}
                            type="button"
                            className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors ${
                                activeTab === 'distribution'
                                    ? 'bg-background text-foreground shadow-sm'
                                    : 'text-muted-foreground hover:text-foreground'
                            }`}
                        >
                            <Layers className="h-4 w-4" aria-hidden="true" />
                            <span>التوزع الجغرافي (2024)</span>
                        </button>
                        <button
                            {...tabs.tabProps('condition')}
                            type="button"
                            className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors ${
                                activeTab === 'condition'
                                    ? 'bg-background text-foreground shadow-sm'
                                    : 'text-muted-foreground hover:text-foreground'
                            }`}
                        >
                            <Activity className="h-4 w-4" aria-hidden="true" />
                            <span>الحالة الراهنة</span>
                        </button>
                        <button
                            {...tabs.tabProps('historical')}
                            type="button"
                            className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition-colors ${
                                activeTab === 'historical'
                                    ? 'bg-background text-foreground shadow-sm'
                                    : 'text-muted-foreground hover:text-foreground'
                            }`}
                        >
                            <History className="h-4 w-4" aria-hidden="true" />
                            <span>التغير التاريخي</span>
                        </button>
                    </div>

                    {/* TAB 1: Geographic Distribution (FAO 2024) */}
                    <section
                        {...tabs.panelProps('distribution')}
                        hidden={activeTab !== 'distribution'}
                        className={activeTab === 'distribution' ? 'space-y-6' : 'hidden'}
                    >
                        <div className="grid gap-6 lg:grid-cols-12">
                            <div className="space-y-4 lg:col-span-7">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                        <h2 className="text-lg font-bold text-foreground">
                                            خريطة الغطاء الأرضي في سوريا ({vegetation.landCover.year})
                                        </h2>
                                        <p className="text-xs text-muted-foreground">
                                            دقة المصدر {vegetation.landCover.resolutionMeters} أمتار (FAO) · دقة تصنيف{' '}
                                            {vegetation.landCover.overallAccuracyPct}% · شبكة العرض والفحص التفاعلي
                                            مجمّعة (~550م لكل نقطة) — اضغط على أي نقطة أو محافظة لعرض تفاصيلها
                                        </p>
                                    </div>
                                    <div className="flex flex-wrap gap-1.5">
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            disabled={!gridReady}
                                            onClick={selectAllClasses}
                                        >
                                            عرض الكل
                                        </Button>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            disabled={!gridReady}
                                            onClick={selectVegetationOnly}
                                        >
                                            الغطاء النباتي فقط
                                        </Button>
                                    </div>
                                </div>

                                <VegetationMap
                                    mode="landcover"
                                    svgMap={svgMap}
                                    rasterBox={rasterBox}
                                    landCover={vegetation.landCover}
                                    currentCondition={vegetation.currentCondition}
                                    activeClasses={activeClasses}
                                    selectedGovId={selectedGovId}
                                    onSelectGov={setSelectedGovId}
                                    inspectedPixel={inspectedPixel}
                                    onInspectPixel={setInspectedPixel}
                                    onGridReadyChange={setGridReady}
                                />

                                {/* 11-class interactive toggle chips */}
                                <div className="rounded-2xl border border-border/70 bg-card p-4">
                                    <p className="mb-3 text-xs font-semibold text-muted-foreground">
                                        تصنيفات FAO (11 فئة) — اضغط لإظهار أو إخفاء كل فئة على الخريطة:
                                    </p>
                                    <div className="flex flex-wrap gap-2">
                                        {vegetation.landCover.classes.map((cls) => {
                                            const active = activeClasses.has(cls.id);
                                            const km2 =
                                                vegetation.landCover.national.classes[String(cls.id)] ?? 0;
                                            const pct =
                                                vegetation.landCover.national.totalKm2 > 0
                                                    ? (km2 / vegetation.landCover.national.totalKm2) * 100
                                                    : 0;
                                            return (
                                                <FilterChip
                                                    key={cls.id}
                                                    active={active}
                                                    disabled={!gridReady}
                                                    onClick={() => toggleClass(cls.id)}
                                                    className="gap-1.5 text-xs disabled:cursor-not-allowed disabled:opacity-50"
                                                >
                                                    <span
                                                        className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm border border-foreground/20"
                                                        style={{ backgroundColor: cls.color }}
                                                        aria-hidden="true"
                                                    />
                                                    <span>{cls.nameAr}</span>
                                                    <span className={active ? 'tabular-nums' : 'tabular-nums text-muted-foreground'}>
                                                        ({formatPct(pct)})
                                                    </span>
                                                </FilterChip>
                                            );
                                        })}
                                    </div>
                                </div>
                            </div>

                            {/* Governorate detail & ranking */}
                            <div className="space-y-4 lg:col-span-5">
                                <div className="rounded-2xl border border-border/70 bg-card p-5">
                                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3">
                                        <h3 className="flex items-center gap-2 text-base font-bold text-foreground">
                                            <MapPin className="h-4 w-4 text-primary" aria-hidden="true" />
                                            تفاصيل محافظة {selectedGovName}
                                        </h3>
                                        <Link
                                            href={`/governorates/${selectedGovId}`}
                                            className="text-xs font-medium text-primary hover:underline"
                                        >
                                            صفحة المحافظة
                                        </Link>
                                    </div>

                                    {selectedGovLc && (
                                        <div className="mt-4 space-y-2.5">
                                            <div className="flex items-center justify-between text-xs text-muted-foreground">
                                                <span>المساحة المحسوبة</span>
                                                <span className="font-semibold tabular-nums text-foreground">
                                                    {formatKm2(selectedGovLc.totalKm2)} كم²
                                                </span>
                                            </div>
                                            {vegetation.landCover.classes.map((cls) => {
                                                const km2 = selectedGovLc.classes[String(cls.id)] ?? 0;
                                                const pct =
                                                    selectedGovLc.totalKm2 > 0
                                                        ? (km2 / selectedGovLc.totalKm2) * 100
                                                        : 0;
                                                if (km2 < 0.5) return null;
                                                return (
                                                    <div key={cls.id} className="space-y-1">
                                                        <div className="flex items-center justify-between text-xs">
                                                            <span className="flex items-center gap-1.5 text-foreground">
                                                                <span
                                                                    className="inline-block h-2.5 w-2.5 rounded-sm"
                                                                    style={{ backgroundColor: cls.color }}
                                                                    aria-hidden="true"
                                                                />
                                                                {cls.nameAr}
                                                            </span>
                                                            <span className="tabular-nums text-muted-foreground">
                                                                {formatKm2(km2)} كم² ({formatPct(pct)})
                                                            </span>
                                                        </div>
                                                        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                                                            <div
                                                                className="h-full rounded-full"
                                                                style={{
                                                                    width: `${Math.min(100, pct)}%`,
                                                                    backgroundColor: cls.color,
                                                                }}
                                                            />
                                                        </div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}
                                </div>

                                {/* Governorate forest ranking */}
                                <div className="rounded-2xl border border-border/70 bg-card p-5">
                                    <h3 className="mb-3 flex items-center gap-2 text-base font-bold text-foreground">
                                        <TreePine className="h-4 w-4 text-primary" aria-hidden="true" />
                                        ترتيب المحافظات حسب مساحة الغابات
                                    </h3>
                                    <ol className="space-y-2.5">
                                        {govForestRanking.map((row, idx) => (
                                            <li key={row.id}>
                                                <button
                                                    type="button"
                                                    onClick={() => setSelectedGovId(row.id)}
                                                    className={`w-full rounded-xl px-2.5 py-1.5 text-start transition-colors hover:bg-muted/60 ${
                                                        selectedGovId === row.id ? 'bg-muted/80' : ''
                                                    }`}
                                                >
                                                    <div className="flex items-center justify-between text-xs">
                                                        <span className="font-medium text-foreground">
                                                            {idx + 1}. {row.nameAr}
                                                        </span>
                                                        <span className="tabular-nums text-muted-foreground">
                                                            {formatKm2(row.forestKm2)} كم² (
                                                            {formatPct(row.forestPct)})
                                                        </span>
                                                    </div>
                                                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                                                        <div
                                                            className="h-full rounded-full bg-primary"
                                                            style={{
                                                                width: `${Math.max(
                                                                    row.forestKm2 > 0 ? 2 : 0,
                                                                    (row.forestKm2 / maxGovForestKm2) * 100,
                                                                )}%`,
                                                            }}
                                                        />
                                                    </div>
                                                </button>
                                            </li>
                                        ))}
                                    </ol>
                                </div>
                            </div>
                        </div>

                        {/* Governorate comparison */}
                        <div className="rounded-2xl border border-border/70 bg-card p-5">
                            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                                <h3 className="flex items-center gap-2 text-base font-bold text-foreground">
                                    <ArrowLeftRight className="h-4 w-4 text-primary" aria-hidden="true" />
                                    مقارنة محافظتين في الغطاء الأرضي
                                </h3>
                                <div className="flex flex-wrap items-center gap-3 text-xs">
                                    <div className="flex items-center gap-2">
                                        <label htmlFor="veg-compare-first" className="text-muted-foreground">
                                            المحافظة الأولى:
                                        </label>
                                        <Select value={selectedGovId} onValueChange={setSelectedGovId}>
                                            <SelectTrigger
                                                id="veg-compare-first"
                                                className="h-9 min-w-[9.5rem] rounded-xl bg-background px-3 text-xs font-medium"
                                            >
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent dir="rtl">
                                                {svgMap.shapes.map((s) => (
                                                    <SelectItem key={s.id} value={s.id}>
                                                        {s.name_ar}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    <div className="flex items-center gap-2">
                                        <label htmlFor="veg-compare-second" className="text-muted-foreground">
                                            المحافظة الثانية:
                                        </label>
                                        <Select value={compareGovId} onValueChange={setCompareGovId}>
                                            <SelectTrigger
                                                id="veg-compare-second"
                                                className="h-9 min-w-[9.5rem] rounded-xl bg-background px-3 text-xs font-medium"
                                            >
                                                <SelectValue />
                                            </SelectTrigger>
                                            <SelectContent dir="rtl">
                                                {svgMap.shapes.map((s) => (
                                                    <SelectItem key={s.id} value={s.id}>
                                                        {s.name_ar}
                                                    </SelectItem>
                                                ))}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                </div>
                            </div>

                            {selectedGovLc && compareGovLc && (
                                <div className="overflow-x-auto">
                                    <table className="w-full text-start text-xs">
                                        <thead>
                                            <tr className="border-b border-border/70 text-muted-foreground">
                                                <th className="py-2 pe-3 text-start font-semibold">التصنيف</th>
                                                <th className="px-3 py-2 text-start font-semibold">
                                                    {selectedGovName}
                                                </th>
                                                <th className="ps-3 py-2 text-start font-semibold">
                                                    {compareGovName}
                                                </th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-border/50">
                                            {vegetation.landCover.classes.map((cls) => {
                                                const a = selectedGovLc.classes[String(cls.id)] ?? 0;
                                                const b = compareGovLc.classes[String(cls.id)] ?? 0;
                                                const aPct =
                                                    selectedGovLc.totalKm2 > 0
                                                        ? (a / selectedGovLc.totalKm2) * 100
                                                        : 0;
                                                const bPct =
                                                    compareGovLc.totalKm2 > 0
                                                        ? (b / compareGovLc.totalKm2) * 100
                                                        : 0;
                                                return (
                                                    <tr key={cls.id}>
                                                        <td className="py-2 pe-3">
                                                            <span className="flex items-center gap-1.5 font-medium text-foreground">
                                                                <span
                                                                    className="inline-block h-2.5 w-2.5 rounded-sm"
                                                                    style={{ backgroundColor: cls.color }}
                                                                    aria-hidden="true"
                                                                />
                                                                {cls.nameAr}
                                                            </span>
                                                        </td>
                                                        <td className="px-3 py-2 tabular-nums text-foreground">
                                                            {formatKm2(a)} كم² ({formatPct(aPct)})
                                                        </td>
                                                        <td className="ps-3 py-2 tabular-nums text-foreground">
                                                            {formatKm2(b)} كم² ({formatPct(bPct)})
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>
                    </section>

                    {/* TAB 2: Current Condition (FAO GIEWS / ASIS) */}
                    <section
                        {...tabs.panelProps('condition')}
                        hidden={activeTab !== 'condition'}
                        className={activeTab === 'condition' ? 'space-y-6' : 'hidden'}
                    >
                        <div className="grid gap-6 lg:grid-cols-12">
                            <div className="space-y-4 lg:col-span-7">
                                <div>
                                    <h2 className="text-lg font-bold text-foreground">
                                        الحالة الراهنة للغطاء النباتي (FAO GIEWS / ASIS)
                                    </h2>
                                    <p className="text-xs text-muted-foreground">
                                        آخر رصد متاح: {vegetation.currentCondition.dekadLabelAr} (
                                        {vegetation.currentCondition.asOf}) — مقارنة بنفس الفترة من السنوات
                                        الماضية
                                    </p>
                                </div>

                                <VegetationMap
                                    mode="condition"
                                    svgMap={svgMap}
                                    rasterBox={rasterBox}
                                    landCover={vegetation.landCover}
                                    currentCondition={vegetation.currentCondition}
                                    activeClasses={activeClasses}
                                    selectedGovId={selectedGovId}
                                    onSelectGov={setSelectedGovId}
                                    inspectedPixel={inspectedPixel}
                                    onInspectPixel={setInspectedPixel}
                                />

                                {/* 5-level legend */}
                                <div className="rounded-2xl border border-border/70 bg-card p-4">
                                    <p className="mb-3 text-xs font-semibold text-muted-foreground">
                                        درجات الحالة النباتية المعتمدة (بالمقارنة التاريخية لنفس العشرية):
                                    </p>
                                    <div className="flex flex-wrap gap-2">
                                        {VEGETATION_CONDITION_LEVELS.map((lvl) => {
                                            const meta = VEGETATION_CONDITION_META[lvl];
                                            return (
                                                <div
                                                    key={lvl}
                                                    className="inline-flex items-center gap-2 rounded-full border border-border/70 bg-muted/30 px-3 py-1 text-xs"
                                                >
                                                    <span
                                                        className="inline-block h-2.5 w-2.5 rounded-full"
                                                        style={{ backgroundColor: meta.color }}
                                                        aria-hidden="true"
                                                    />
                                                    <span className="font-medium text-foreground">
                                                        {meta.labelAr}
                                                    </span>
                                                    <span className="tabular-nums text-muted-foreground">
                                                        ({conditionCounts[lvl] ?? 0})
                                                    </span>
                                                </div>
                                            );
                                        })}
                                    </div>
                                    <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
                                        قاعدة التصنيف (مؤشر VHI مُدرَّج في FAO ASIS بين الحدّين الأدنى والأقصى
                                        التاريخيّين من 0 إلى 1 وتُقدَّم حالات التراجع عند التداخل؛ بينما MVHI هو
                                        المتوسط الموسمي للعرض السياقي فقط): تراجع شديد (ASI ≥ 50% أو VHI &lt; 0.35)،
                                        تراجع ملحوظ (ASI ≥ 10% أو VHI &lt; 0.45)، تحسن كبير (VHI ≥ 0.65)، أفضل من
                                        المعتاد (VHI ≥ 0.55)، وضمن المعتاد فيما عدا ذلك.
                                    </p>
                                </div>
                            </div>

                            <div className="space-y-4 lg:col-span-5">
                                {selectedGovCond && selectedGovCondMeta && (
                                    <div className="rounded-2xl border border-border/70 bg-card p-5">
                                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-3">
                                            <h3 className="flex items-center gap-2 text-base font-bold text-foreground">
                                                <MapPin className="h-4 w-4 text-primary" aria-hidden="true" />
                                                حالة {selectedGovName}
                                            </h3>
                                            <Badge variant="outline" className={selectedGovCondMeta.badgeClass}>
                                                {selectedGovCondMeta.labelAr}
                                            </Badge>
                                        </div>

                                        <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
                                            <div className="rounded-xl bg-muted/40 p-3">
                                                <dt className="text-muted-foreground">مؤشر الصحة النباتية (VHI)</dt>
                                                <dd className="mt-1 text-lg font-bold tabular-nums text-foreground">
                                                    {selectedGovCond.vhi !== null
                                                        ? selectedGovCond.vhi.toLocaleString('en-US', {
                                                              maximumFractionDigits: 2,
                                                          })
                                                        : '—'}
                                                </dd>
                                            </div>
                                            <div className="rounded-xl bg-muted/40 p-3">
                                                <dt className="text-muted-foreground">المتوسط الموسمي (MVHI)</dt>
                                                <dd className="mt-1 text-lg font-bold tabular-nums text-foreground">
                                                    {selectedGovCond.mvhi !== null
                                                        ? selectedGovCond.mvhi.toLocaleString('en-US', {
                                                              maximumFractionDigits: 2,
                                                          })
                                                        : '—'}
                                                </dd>
                                            </div>
                                            <div className="rounded-xl bg-muted/40 p-3">
                                                <dt className="text-muted-foreground">الإجهاد المائي الزراعي (ASI)</dt>
                                                <dd className="mt-1 text-lg font-bold tabular-nums text-foreground">
                                                    {selectedGovCond.asi !== null
                                                        ? `${selectedGovCond.asi.toLocaleString('en-US', {
                                                              maximumFractionDigits: 1,
                                                          })}%`
                                                        : '—'}
                                                </dd>
                                            </div>
                                            <div className="rounded-xl bg-muted/40 p-3">
                                                <dt className="text-muted-foreground">مؤشر الاخضرار (NDVI)</dt>
                                                <dd className="mt-1 text-lg font-bold tabular-nums text-foreground">
                                                    {selectedGovCond.ndvi !== null
                                                        ? selectedGovCond.ndvi.toLocaleString('en-US', {
                                                              maximumFractionDigits: 3,
                                                          })
                                                        : '—'}
                                                </dd>
                                            </div>
                                        </dl>

                                        <p className="mt-3 text-xs text-muted-foreground">
                                            تاريخ آخر رصد عشري: {vegetation.currentCondition.dekadLabelAr}
                                        </p>
                                    </div>
                                )}

                                <div className="rounded-2xl border border-warning/30 bg-warning/10 p-4 text-xs leading-relaxed text-foreground">
                                    <p className="mb-1.5 flex items-center gap-1.5 font-bold">
                                        <Info className="h-4 w-4 text-warning" aria-hidden="true" />
                                        تنبيه منهجي مهم
                                    </p>
                                    <p className="text-muted-foreground">
                                        {vegetation.currentCondition.disclaimerAr}
                                    </p>
                                </div>

                                {/* All governorates quick status list */}
                                <div className="rounded-2xl border border-border/70 bg-card p-4">
                                    <h3 className="mb-3 text-sm font-bold text-foreground">
                                        حالة جميع المحافظات
                                    </h3>
                                    <div className="grid grid-cols-2 gap-1.5">
                                        {svgMap.shapes.map((s) => {
                                            const c = vegetation.currentCondition.governorates[s.id];
                                            const meta = c ? VEGETATION_CONDITION_META[c.level] : null;
                                            return (
                                                <button
                                                    key={s.id}
                                                    type="button"
                                                    onClick={() => setSelectedGovId(s.id)}
                                                    className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs transition-colors ${
                                                        selectedGovId === s.id
                                                            ? 'border-primary bg-primary/5 font-semibold'
                                                            : 'border-border/60 hover:bg-muted/50'
                                                    }`}
                                                >
                                                    <span className="truncate text-foreground">{s.name_ar}</span>
                                                    {meta && (
                                                        <span
                                                            className="ms-1.5 inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                                                            style={{ backgroundColor: meta.color }}
                                                            title={meta.labelAr}
                                                            aria-label={meta.labelAr}
                                                        />
                                                    )}
                                                </button>
                                            );
                                        })}
                                    </div>
                                </div>
                            </div>
                        </div>
                    </section>

                    {/* TAB 3: Historical Change (2001–2025) */}
                    <section
                        {...tabs.panelProps('historical')}
                        hidden={activeTab !== 'historical'}
                        className={activeTab === 'historical' ? 'space-y-6' : 'hidden'}
                    >
                        <div className="grid gap-6 lg:grid-cols-2">
                            <div className="space-y-4 rounded-2xl border border-border/70 bg-card p-5">
                                <h2 className="flex items-center gap-2 text-lg font-bold text-foreground">
                                    <Flame className="h-5 w-5 text-destructive" aria-hidden="true" />
                                    خسارة الغطاء الشجري ({vegetation.historical.periodLabel})
                                </h2>
                                <p className="text-xs text-muted-foreground">
                                    وفق بيانات مرصد الغابات العالمي (Global Forest Watch) وتقييم الموارد
                                    الحرجية (FAO FRA)
                                </p>

                                <div className="overflow-x-auto">
                                    <table className="w-full text-start text-sm">
                                        <thead>
                                            <tr className="border-b border-border/70 text-xs text-muted-foreground">
                                                <th className="py-2 text-start font-semibold">
                                                    سبب خسارة الغطاء الشجري
                                                </th>
                                                <th className="py-2 text-end font-semibold">المساحة</th>
                                            </tr>
                                        </thead>
                                        <tbody className="divide-y divide-border/50">
                                            <tr>
                                                <td className="py-2.5 text-foreground">الحرائق</td>
                                                <td className="py-2.5 text-end font-semibold tabular-nums text-foreground">
                                                    {formatKm2(vegetation.historical.treeCoverLoss.fireKm2)} كم²
                                                </td>
                                            </tr>
                                            <tr>
                                                <td className="py-2.5 text-foreground">الأسباب الأخرى</td>
                                                <td className="py-2.5 text-end font-semibold tabular-nums text-foreground">
                                                    {formatKm2(vegetation.historical.treeCoverLoss.otherKm2)} كم²
                                                </td>
                                            </tr>
                                            <tr className="bg-muted/30 font-bold">
                                                <td className="py-2.5 text-foreground">الإجمالي التراكمي</td>
                                                <td className="py-2.5 text-end tabular-nums text-foreground">
                                                    {formatKm2(vegetation.historical.treeCoverLoss.totalKm2)} كم²
                                                </td>
                                            </tr>
                                        </tbody>
                                    </table>
                                </div>

                                <div className="space-y-2 rounded-xl border border-border/60 bg-muted/30 p-3.5 text-xs leading-relaxed text-muted-foreground">
                                    <p className="flex items-start gap-1.5 text-foreground">
                                        <AlertTriangle
                                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning"
                                            aria-hidden="true"
                                        />
                                        <span>{vegetation.historical.treeCoverLoss.caveatAr}</span>
                                    </p>
                                    <p>{vegetation.historical.treeCoverLoss.concentrationNoteAr}</p>
                                </div>
                            </div>

                            <div className="space-y-4 rounded-2xl border border-border/70 bg-card p-5">
                                <h2 className="flex items-center gap-2 text-lg font-bold text-foreground">
                                    <Sprout className="h-5 w-5 text-primary" aria-hidden="true" />
                                    تغيّر الأراضي الزراعية والري عبر الزمن
                                </h2>
                                <p className="text-xs text-muted-foreground">
                                    مؤشرات البنك الدولي (Syria Economic Monitor)، وDynamic World، وNASA MODIS
                                </p>

                                <dl className="grid grid-cols-2 gap-3 text-xs">
                                    <div className="rounded-xl bg-muted/40 p-3.5">
                                        <dt className="text-muted-foreground">تراجع الزراعة المروية النشطة</dt>
                                        <dd className="mt-1 text-2xl font-bold tabular-nums text-foreground">
                                            -{vegetation.historical.croplandShifts.irrigatedDropPct}%
                                        </dd>
                                        <dd className="mt-0.5 text-muted-foreground">مقارنة بعام 2010</dd>
                                    </div>
                                    <div className="rounded-xl bg-muted/40 p-3.5">
                                        <dt className="text-muted-foreground">حصة المروي من الأراضي الزراعية</dt>
                                        <dd className="mt-1 text-2xl font-bold tabular-nums text-foreground">
                                            {vegetation.historical.croplandShifts.irrigatedShareBeforePct}% ←{' '}
                                            {vegetation.historical.croplandShifts.irrigatedShareAfterPct}%
                                        </dd>
                                        <dd className="mt-0.5 text-muted-foreground">تراجع مستمر منذ 2010</dd>
                                    </div>
                                </dl>

                                <p className="text-sm leading-relaxed text-muted-foreground">
                                    {vegetation.historical.croplandShifts.summaryAr}
                                </p>
                                <p className="rounded-xl border border-border/60 bg-muted/30 p-3 text-xs text-muted-foreground">
                                    تقدير تغيّر الإنتاجية مقارنة بالمعدلات التاريخية:{' '}
                                    <strong className="text-foreground">
                                        {vegetation.historical.croplandShifts.yieldDropRangeAr}
                                    </strong>
                                </p>
                            </div>
                        </div>
                    </section>

                    {/* Sources & footer */}
                    <section
                        aria-labelledby="vegetation-sources"
                        className="rounded-2xl border border-border/70 bg-card p-5"
                    >
                        <h2 id="vegetation-sources" className="mb-3 text-base font-bold text-foreground">
                            المصادر والمنهجيات العلمية الموثّقة
                        </h2>
                        <div className="grid gap-4 text-xs md:grid-cols-3">
                            <div>
                                <p className="mb-2 font-semibold text-foreground">
                                    الغطاء الأرضي ({vegetation.landCover.year} — {vegetation.landCover.license})
                                </p>
                                <ul className="space-y-1.5">
                                    {vegetation.landCover.sources.map((s) => (
                                        <li key={s.url}>
                                            <a
                                                href={s.url}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex items-center gap-1 text-primary hover:underline"
                                            >
                                                <span>{s.title}</span>
                                                <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                                            </a>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                            <div>
                                <p className="mb-2 font-semibold text-foreground">الحالة الراهنة (GIEWS / ASIS)</p>
                                <ul className="space-y-1.5">
                                    {vegetation.currentCondition.sources.map((s) => (
                                        <li key={s.url}>
                                            <a
                                                href={s.url}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex items-center gap-1 text-primary hover:underline"
                                            >
                                                <span>{s.title}</span>
                                                <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                                            </a>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                            <div>
                                <p className="mb-2 font-semibold text-foreground">السلاسل الزمنية والتاريخية</p>
                                <ul className="space-y-1.5">
                                    {vegetation.historical.sources.map((s) => (
                                        <li key={s.url}>
                                            <a
                                                href={s.url}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex items-center gap-1 text-primary hover:underline"
                                            >
                                                <span>{s.title}</span>
                                                <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                                            </a>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        </div>

                        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3 text-xs text-muted-foreground">
                            <span>آخر مراجعة للبيانات: {formatReviewDate(vegetation.meta.lastReviewed)}</span>
                            <div className="flex flex-wrap gap-3">
                                <Link href="/ghars/campaigns" prefetch className="text-primary hover:underline">
                                    الحملات الوطنية للتشجير
                                </Link>
                                <Link href="/ghars/advisor" prefetch className="text-primary hover:underline">
                                    محرك الزراعة المنزلية
                                </Link>
                                <Link href="/ghars" prefetch className="text-primary hover:underline">
                                    دليل غرس للنباتات
                                </Link>
                            </div>
                        </div>
                    </section>
                </PageBody>
            </div>
        </MainLayout>
    );
}
