import React, { useMemo, useState } from 'react';
import { Link } from '@inertiajs/react';
import { ArrowLeft, ChevronDown, ExternalLink, Layers, MapPin, Radio, Satellite } from 'lucide-react';
import MainLayout from '@/Layouts/MainLayout';
import { PageBody, PageHeader } from '@/Components/layout';
import { SectionHeading } from '@/Components/brand/SectionHeading';
import { StatusBadge, type StatusTone } from '@/Components/brand/StatusBadge';
import { ResponsiveTable } from '@/Components/directory/ResponsiveTable';
import BdiText from '@/Components/BdiText';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/Components/ui/select';
import { Separator } from '@/Components/ui/separator';
import { TableCell, TableHead, TableRow } from '@/Components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/Components/ui/tabs';
import { cn } from '@/Lib/utils';
import { GOVERNORATES } from '@/Domain/geography/governorates';
import {
    BORDER_CROSSINGS,
    CITIES,
    FIBER_SEGMENTS,
    GOVERNORATE_STATUS,
    INTERNATIONAL_ROUTES,
    ITU_SEGMENTS,
    MAP_ZONES,
    OPERATORS,
    SERVICE_STATUS_META,
    SILKLINK_CORRIDORS,
    SILKLINK_NODES,
    SOURCE_BY_ID,
    SOURCE_INDEX_BY_ID,
    SOURCES,
    STARLINK_POINTS,
    STARLINK_TIMELINE,
    TIMELINE,
    TOWNS,
    type ServiceStatusKey,
    type SourceId,
} from '@/Domain/telecomMap/data';
import { ISO_TO_PCODE, isOnSilkLinkCorridor, PCODE_TO_ISO } from '@/Domain/telecomMap/projection';
import {
    TelecomSvgMap,
    type MapSelection,
    type TelecomLayersState,
} from './TelecomSvgMap';

const LAYER_TOGGLES: readonly { key: keyof TelecomLayersState; label: string }[] = [
    { key: 'status', label: 'حالة الخدمة' },
    { key: 'bb', label: 'الفايبر' },
    { key: 'sl', label: 'سيلك لينك' },
    { key: 'routes', label: 'الكابلات البحرية' },
    { key: 'star', label: 'ستارلينك' },
    { key: 'towns', label: 'المدن والبلدات' },
    { key: 'itu', label: 'بيانات ITU' },
    { key: 'alt', label: 'الشبكات البديلة' },
    { key: 'labels', label: 'أسماء المحافظات' },
];

const SEGMENT_KIND_META: Record<'c' | 'i' | 'x', { label: string; short: string; tone: StatusTone }> = {
    c: { label: 'مؤكد بتقرير عطل أو إصلاح', short: 'مؤكد', tone: 'done' },
    i: { label: 'مسار مفترض (غير منشور رسميًا)', short: 'مفترض', tone: 'pending' },
    x: { label: 'ربط بري دولي قائم', short: 'دولي قائم', tone: 'progress' },
};

const COMPACT_KPIS: readonly {
    value: string;
    isLtrValue?: boolean;
    label: string;
    meta: string;
    sourceId: SourceId;
}[] = [
    {
        value: '21.2 مليون',
        label: 'اتصال خلوي نشط',
        meta: '79.5% من السكان',
        sourceId: 'datareportal-2027',
    },
    {
        value: '35.8%',
        label: 'مستخدمو الإنترنت',
        meta: '9.54 مليون مستخدم',
        sourceId: 'datareportal-2027',
    },
    {
        value: '24.7 / 3.35',
        isLtrValue: true,
        label: 'تنزيل موبايل / ثابت',
        meta: 'ميغابت/ث (Ookla)',
        sourceId: 'datareportal-2026',
    },
    {
        value: '25%',
        label: 'أبراج مربوطة بالفايبر',
        meta: 'تغطية كاملة خلال ~3 سنوات',
        sourceId: 'enab-haykal-3y',
    },
];

const GOVERNORATES_BY_PCODE = Object.fromEntries(GOVERNORATES.map((g) => [g.pcode, g]));
const ORDERED_GOVERNORATES = [...GOVERNORATES].sort((a, b) => a.optionOrder - b.optionOrder);

function SourceCitations({ ids }: { ids: readonly SourceId[] }) {
    if (ids.length === 0) return null;
    return (
        <span className="inline-flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
            {ids.map((id) => {
                const source = SOURCE_BY_ID[id];
                const num = SOURCE_INDEX_BY_ID[id];
                return (
                    <a
                        key={id}
                        href={source.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={source.title}
                        className="tabular-nums underline decoration-border underline-offset-2 transition-colors hover:text-foreground"
                    >
                        [{num}]
                    </a>
                );
            })}
        </span>
    );
}

function DetailPanel({ selection }: { selection: MapSelection }) {
    if (selection.kind === 'gov') {
        const data = GOVERNORATE_STATUS[selection.iso];
        if (!data) return null;
        const meta = SERVICE_STATUS_META[data.status];
        const pcode = ISO_TO_PCODE[selection.iso];
        const canonicalGov = pcode ? GOVERNORATES_BY_PCODE[pcode] : undefined;

        return (
            <div className="space-y-4">
                <div className="space-y-2">
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>تفاصيل المحافظة</span>
                    </div>
                    <h2 className="font-display text-2xl font-extrabold leading-tight text-foreground">
                        {canonicalGov?.nameAr ?? data.ar}
                    </h2>
                    <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
                </div>

                <dl className="space-y-3 text-sm">
                    <div>
                        <dt className="font-semibold text-foreground">المشغلون</dt>
                        <dd className="mt-1 leading-relaxed text-muted-foreground">
                            <BdiText text={data.operators} />
                        </dd>
                    </div>
                    <div>
                        <dt className="font-semibold text-foreground">ما تقوله التقارير</dt>
                        <dd className="mt-1">
                            <ul className="list-disc space-y-1.5 ps-5 leading-relaxed text-muted-foreground">
                                {data.facts.map((fact, idx) => (
                                    <li key={idx}>
                                        <BdiText text={fact} />
                                    </li>
                                ))}
                            </ul>
                        </dd>
                    </div>
                    <div>
                        <dt className="font-semibold text-foreground">بدائل يستخدمها السكان</dt>
                        <dd className="mt-1 text-muted-foreground">
                            <BdiText text={data.alternatives} />
                        </dd>
                    </div>
                </dl>

                {data.sources.length > 0 && (
                    <div className="border-t border-border pt-3 text-xs text-muted-foreground">
                        <span className="me-1.5 font-medium">المصادر:</span>
                        <SourceCitations ids={data.sources} />
                    </div>
                )}

                {canonicalGov && (
                    <div className="pt-1">
                        <Button variant="outline" size="sm" asChild className="w-full justify-between">
                            <Link href={`/governorates/${canonicalGov.id}`}>
                                <span>صفحة محافظة {canonicalGov.nameAr}</span>
                                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                            </Link>
                        </Button>
                    </div>
                )}
            </div>
        );
    }

    if (selection.kind === 'seg') {
        const seg = FIBER_SEGMENTS.find((item) => item.id === selection.id);
        if (!seg) return null;
        const kindMeta = SEGMENT_KIND_META[seg.kind];
        const onSilkLink = isOnSilkLinkCorridor(seg.path, SILKLINK_CORRIDORS);

        return (
            <div className="space-y-4">
                <div className="space-y-2">
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Radio className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>مقطع ألياف ضوئية</span>
                    </div>
                    <h2 className="font-display text-xl font-extrabold leading-tight text-foreground">
                        {seg.ar}
                    </h2>
                    <StatusBadge tone={kindMeta.tone}>{kindMeta.label}</StatusBadge>
                </div>

                <dl className="space-y-3 text-sm">
                    <div>
                        <dt className="font-semibold text-foreground">ما نعرفه</dt>
                        <dd className="mt-1 leading-relaxed text-muted-foreground">
                            <BdiText text={seg.notes} />
                        </dd>
                    </div>
                    <div>
                        <dt className="font-semibold text-foreground">في بيانات الاتحاد الدولي (ITU)؟</dt>
                        <dd className="mt-1 text-muted-foreground">
                            {seg.itu === 1
                                ? 'نعم: «في الخدمة» عند تسجيل البيانات نحو 2013'
                                : seg.itu === 2
                                  ? 'نعم: «مخطط» عند تسجيل البيانات نحو 2013'
                                  : 'غير موجود'}
                        </dd>
                    </div>
                    <div>
                        <dt className="font-semibold text-foreground">ضمن مخطط سيلك لينك؟</dt>
                        <dd className="mt-1 text-muted-foreground">
                            {onSilkLink ? 'نعم، يقع على ممر تخطيطي' : 'غير مذكور'}
                        </dd>
                    </div>
                </dl>

                {seg.sources.length > 0 && (
                    <div className="border-t border-border pt-3 text-xs text-muted-foreground">
                        <span className="me-1.5 font-medium">المصادر:</span>
                        <SourceCitations ids={seg.sources} />
                    </div>
                )}
            </div>
        );
    }

    const star = STARLINK_POINTS.find((item) => item.id === selection.id);
    if (!star) return null;

    return (
        <div className="space-y-4">
            <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Satellite className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>الإنترنت الفضائي</span>
                </div>
                <h2 className="font-display text-2xl font-extrabold leading-tight text-foreground">
                    ستارلينك: {star.ar}
                </h2>
                <StatusBadge tone="progress">استخدام موثّق دون ترخيص رسمي</StatusBadge>
            </div>

            <dl className="space-y-3 text-sm">
                <div>
                    <dt className="font-semibold text-foreground">ما نعرفه</dt>
                    <dd className="mt-1 leading-relaxed text-muted-foreground">{star.notes}</dd>
                </div>
                <div>
                    <dt className="font-semibold text-foreground">الوضع القانوني</dt>
                    <dd className="mt-1 leading-relaxed text-muted-foreground">
                        <BdiText text="الحيازة أو التوزيع دون ترخيص مخالفة منذ شباط 2025، ولا خدمة رسمية حتى الآن رغم المفاوضات مع SpaceX." />
                    </dd>
                </div>
            </dl>

            <div className="border-t border-border pt-3 text-xs text-muted-foreground">
                <span className="me-1.5 font-medium">المصادر:</span>
                <SourceCitations ids={star.sources} />
            </div>
        </div>
    );
}

export default function TelecomMapIndex() {
    const [layers, setLayers] = useState<TelecomLayersState>({
        status: true,
        bb: true,
        itu: false,
        sl: true,
        routes: true,
        star: true,
        towns: true,
        alt: false,
        labels: false,
    });
    const [zoneIndex, setZoneIndex] = useState(0);
    const [selection, setSelection] = useState<MapSelection>({ kind: 'gov', iso: 'SY-HA' });

    const toggleLayer = (key: keyof TelecomLayersState) => {
        setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
    };

    const statusCounts = useMemo(() => {
        const counts: Record<ServiceStatusKey, number> = { s1: 0, s2: 0, s3: 0, s4: 0, s0: 0 };
        for (const item of Object.values(GOVERNORATE_STATUS)) {
            counts[item.status] += 1;
        }
        return counts;
    }, []);

    const segmentCounts = useMemo(
        () => ({
            c: FIBER_SEGMENTS.filter((s) => s.kind === 'c').length,
            i: FIBER_SEGMENTS.filter((s) => s.kind === 'i').length,
            x: FIBER_SEGMENTS.filter((s) => s.kind === 'x').length,
        }),
        [],
    );

    const ituCounts = useMemo(
        () => ({
            O: ITU_SEGMENTS.filter((s) => s.status === 'O').length,
            P: ITU_SEGMENTS.filter((s) => s.status === 'P').length,
        }),
        [],
    );

    const activeZone = MAP_ZONES[zoneIndex] ?? MAP_ZONES[0];
    const selectedGovIso = selection.kind === 'gov' ? selection.iso : undefined;

    return (
        <MainLayout>
            <PageHeader
                width="default"
                divider
                title="خريطة اتصالات سوريا"
                description="رصد تفاعلي موثّق بالمصادر لحالة التغطية الخلوية والإنترنت والألياف الضوئية والكابلات البحرية ومشروع سيلك لينك وستارلينك في المحافظات الأربع عشرة (نهاية 2026)."
            />

            <PageBody width="default" className="space-y-8 pt-5">
                {/* Compact 4-stat KPI strip: clean 2x2 on mobile (no orphan), 4x1 on desktop */}
                <section aria-label="أرقام رئيسية عن قطاع الاتصالات" dir="rtl">
                    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                        {COMPACT_KPIS.map((kpi) => (
                            <div
                                key={kpi.label}
                                className="rounded-[calc(var(--radius)+4px)] border border-border bg-card p-3.5 md:p-4"
                            >
                                <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                                    <span className="truncate font-medium">{kpi.label}</span>
                                    <SourceCitations ids={[kpi.sourceId]} />
                                </div>
                                <div className="mt-1.5 font-display text-2xl font-extrabold leading-none tabular-nums text-foreground md:text-[28px]">
                                    {kpi.isLtrValue ? <bdi dir="ltr">{kpi.value}</bdi> : kpi.value}
                                </div>
                                <p className="mt-1.5 truncate text-[11px] text-muted-foreground md:text-xs">
                                    <BdiText text={kpi.meta} />
                                </p>
                            </div>
                        ))}
                    </div>
                </section>

                {/* Interactive Map + Sticky Detail Panel */}
                <section aria-label="الخريطة التفاعلية والتفاصيل" dir="rtl" className="space-y-3.5">
                    {/* Single responsive toolbar: full-width Select + single-row scrollable zoom bar on mobile */}
                    <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                        <Select
                            dir="rtl"
                            value={selectedGovIso}
                            onValueChange={(iso) => setSelection({ kind: 'gov', iso })}
                        >
                            <SelectTrigger
                                aria-label="اختيار محافظة لعرض تفاصيلها"
                                className="w-full bg-card sm:w-56"
                            >
                                <SelectValue placeholder="انتقال سريع لمحافظة..." />
                            </SelectTrigger>
                            <SelectContent>
                                {ORDERED_GOVERNORATES.map((gov) => {
                                    const iso = PCODE_TO_ISO[gov.pcode];
                                    if (!iso) return null;
                                    return (
                                        <SelectItem key={gov.id} value={iso}>
                                            {gov.nameAr}
                                        </SelectItem>
                                    );
                                })}
                            </SelectContent>
                        </Select>

                        <div
                            role="group"
                            aria-label="تكبير منطقة"
                            className="no-scrollbar flex items-center gap-1 overflow-x-auto rounded-lg border border-border bg-muted/60 p-1"
                        >
                            {MAP_ZONES.map((zone, idx) => {
                                const active = zoneIndex === idx;
                                return (
                                    <button
                                        key={zone.id}
                                        type="button"
                                        aria-pressed={active}
                                        onClick={() => setZoneIndex(idx)}
                                        className={cn(
                                            'shrink-0 whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                            active
                                                ? 'bg-card text-foreground shadow-sm'
                                                : 'text-muted-foreground hover:text-foreground',
                                        )}
                                    >
                                        {zone.label}
                                    </button>
                                );
                            })}
                        </div>
                    </div>

                    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
                        {/* Map Surface Card */}
                        <div className="space-y-3.5 rounded-[calc(var(--radius)+4px)] border border-border bg-card p-3.5 md:p-4">
                            {/* Layer toggles: single-row horizontal swipe on mobile, clean wrap on desktop */}
                            <div
                                className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5 md:flex-wrap md:overflow-visible md:pb-0"
                                role="group"
                                aria-label="طبقات الخريطة"
                            >
                                <span className="me-1 inline-flex shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground">
                                    <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                                    الطبقات:
                                </span>
                                {LAYER_TOGGLES.map((toggle) => {
                                    const pressed = layers[toggle.key];
                                    return (
                                        <button
                                            key={toggle.key}
                                            type="button"
                                            aria-pressed={pressed}
                                            onClick={() => toggleLayer(toggle.key)}
                                            className={cn(
                                                'shrink-0 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                                pressed
                                                    ? 'border-primary/40 bg-primary/12 text-foreground'
                                                    : 'border-border bg-background text-muted-foreground hover:border-foreground/30 hover:text-foreground',
                                            )}
                                        >
                                            {toggle.label}
                                        </button>
                                    );
                                })}
                            </div>

                            {/* SVG Map */}
                            <div className="overflow-hidden rounded-lg border border-border bg-background/40">
                                <TelecomSvgMap
                                    layers={layers}
                                    zoneBounds={activeZone.bounds}
                                    selection={selection}
                                    onSelect={setSelection}
                                />
                            </div>

                            {/* Compact color key strip on mobile, full 3-col legend on md+ */}
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-border pt-3 text-[11px] md:hidden">
                                {(['s1', 's2', 's3', 's4', 's0'] as ServiceStatusKey[]).map((key) => (
                                    <span key={key} className="inline-flex items-center gap-1.5 text-foreground">
                                        <span
                                            className="inline-block h-2.5 w-4 shrink-0 rounded-sm border border-border"
                                            style={{ backgroundColor: SERVICE_STATUS_META[key].fill }}
                                            aria-hidden="true"
                                        />
                                        <span>{SERVICE_STATUS_META[key].label}</span>
                                    </span>
                                ))}
                            </div>

                            <div className="hidden grid-cols-2 gap-4 border-t border-border pt-4 text-xs md:grid xl:grid-cols-3">
                                <div>
                                    <p className="mb-2 flex items-center justify-between font-bold text-foreground">
                                        <span>حالة الخدمة في المحافظة</span>
                                        <span className="font-normal text-muted-foreground">
                                            {layers.status ? 'عدد المحافظات' : 'مخفية'}
                                        </span>
                                    </p>
                                    <ul className="space-y-1.5">
                                        {(['s1', 's2', 's3', 's4', 's0'] as ServiceStatusKey[]).map((key) => (
                                            <li key={key} className="flex items-center justify-between gap-2">
                                                <span className="flex items-center gap-2">
                                                    <span
                                                        className="inline-block h-3.5 w-7 shrink-0 rounded-sm border border-border"
                                                        style={{ backgroundColor: SERVICE_STATUS_META[key].fill }}
                                                        aria-hidden="true"
                                                    />
                                                    <span className="text-foreground">{SERVICE_STATUS_META[key].label}</span>
                                                </span>
                                                <span className="tabular-nums text-muted-foreground">{statusCounts[key]}</span>
                                            </li>
                                        ))}
                                    </ul>
                                </div>

                                <div>
                                    <p className="mb-2 flex items-center justify-between font-bold text-foreground">
                                        <span>خطوط الفايبر الوطنية</span>
                                        <span className="font-normal text-muted-foreground">
                                            {layers.bb ? 'عدد المقاطع' : 'مخفية'}
                                        </span>
                                    </p>
                                    <ul className="space-y-1.5">
                                        <li className="flex items-center justify-between gap-2">
                                            <span className="flex items-center gap-2">
                                                <svg className="h-3.5 w-7 shrink-0" viewBox="0 0 28 14" aria-hidden="true">
                                                    <path d="M2 7H26" stroke="hsl(var(--foreground))" strokeWidth="3" strokeLinecap="round" />
                                                </svg>
                                                <span>مقطع مؤكد (ITU أو تقرير)</span>
                                            </span>
                                            <span className="tabular-nums text-muted-foreground">{segmentCounts.c}</span>
                                        </li>
                                        <li className="flex items-center justify-between gap-2">
                                            <span className="flex items-center gap-2">
                                                <svg className="h-3.5 w-7 shrink-0" viewBox="0 0 28 14" aria-hidden="true">
                                                    <path d="M2 7H26" stroke="hsl(var(--foreground))" strokeWidth="2.5" strokeDasharray="2 4" strokeLinecap="round" />
                                                </svg>
                                                <span>مقطع مفترض (على الطريق)</span>
                                            </span>
                                            <span className="tabular-nums text-muted-foreground">{segmentCounts.i}</span>
                                        </li>
                                        <li className="flex items-center justify-between gap-2">
                                            <span className="flex items-center gap-2">
                                                <svg className="h-3.5 w-7 shrink-0" viewBox="0 0 28 14" aria-hidden="true">
                                                    <path d="M2 7H26" stroke="hsl(var(--info))" strokeWidth="3" strokeLinecap="round" />
                                                </svg>
                                                <span>ربط بري دولي قائم</span>
                                            </span>
                                            <span className="tabular-nums text-muted-foreground">{segmentCounts.x}</span>
                                        </li>
                                    </ul>
                                </div>

                                <div className="space-y-3">
                                    <div>
                                        <p className="mb-1.5 flex items-center justify-between font-bold text-foreground">
                                            <span>سيلك لينك (مخطط تخطيطي)</span>
                                            <span className="font-normal text-muted-foreground">
                                                {layers.sl ? `${SILKLINK_NODES.length} عقد · ${BORDER_CROSSINGS.length} معابر` : 'مخفية'}
                                            </span>
                                        </p>
                                        <p className="text-muted-foreground">
                                            الممرات المرسومة باللون الكهرماني تقريبية بين النقاط المعلنة؛ المسار الرسمي غير منشور.
                                        </p>
                                    </div>
                                    <div>
                                        <p className="mb-1.5 flex items-center justify-between font-bold text-foreground">
                                            <span>بيانات ITU (نحو 2013)</span>
                                            <span className="tabular-nums font-normal text-muted-foreground">
                                                {layers.itu ? `${ituCounts.O} عامل · ${ituCounts.P} مخطط` : 'مخفية'}
                                            </span>
                                        </p>
                                        <p className="text-muted-foreground">
                                            المراكز: {CITIES.length} · البلدات: {TOWNS.filter(([n]) => !n.startsWith('معبر')).length} · ستارلينك: {STARLINK_POINTS.length}
                                        </p>
                                    </div>
                                </div>
                            </div>

                            <Separator className="hidden md:block" />
                            <p className="text-xs leading-relaxed text-muted-foreground">
                                التصنيف تقدير تحريري مبني على التقارير المنشورة وليس قياسًا ميدانيًا للتغطية. اضغط على أي محافظة أو مقطع فايبر أو نقطة ستارلينك لعرض التفاصيل.
                            </p>
                        </div>

                        {/* Sticky Detail Panel */}
                        <div
                            role="region"
                            aria-live="polite"
                            aria-label="تفاصيل العنصر المحدد على الخريطة"
                            className="rounded-[calc(var(--radius)+4px)] border border-border bg-card p-4 md:p-5 lg:sticky lg:top-20"
                        >
                            <DetailPanel selection={selection} />
                        </div>
                    </div>
                </section>

                {/* Tabbed Reference Datasets (keeps mobile & desktop crisp instead of 5 stacked walls of tables) */}
                <section aria-label="البيانات التفصيلية للبنية التحتية" dir="rtl" className="space-y-4">
                    <SectionHeading description="استعرض تفاصيل شبكة الألياف الضوئية، المسارات الدولية، وضع ستارلينك، والمشغلين ومحطات 2025–2026.">
                        البيانات التفصيلية للبنية التحتية
                    </SectionHeading>

                    <Tabs defaultValue="fiber" dir="rtl" className="w-full">
                        <TabsList className="no-scrollbar flex h-auto w-full justify-start gap-1 overflow-x-auto p-1 sm:w-fit">
                            <TabsTrigger value="fiber" className="shrink-0">
                                الألياف الضوئية ({FIBER_SEGMENTS.length})
                            </TabsTrigger>
                            <TabsTrigger value="routes" className="shrink-0">
                                المسارات الدولية ({INTERNATIONAL_ROUTES.length})
                            </TabsTrigger>
                            <TabsTrigger value="starlink" className="shrink-0">
                                ستارلينك ({STARLINK_TIMELINE.length})
                            </TabsTrigger>
                            <TabsTrigger value="operators" className="shrink-0">
                                المشغلون والخط الزمني
                            </TabsTrigger>
                        </TabsList>

                        <TabsContent value="fiber" className="mt-4 space-y-3">
                            <p className="text-sm text-muted-foreground">
                                أوثق مصدر عام هو طبقة شبكات النقل في خرائط الاتحاد الدولي للاتصالات (BBmaps نحو 2013)، وهي قديمة وناقصة لا تشمل الشرق إطلاقًا؛ لذلك تجمع الخريطة بين المقاطع المؤكدة والمفترضة وطبقة ITU الخام وممرات سيلك لينك التخطيطية.
                            </p>
                            <ResponsiveTable
                                items={FIBER_SEGMENTS}
                                getKey={(seg) => seg.id}
                                mobileLabel="مقاطع شبكة الألياف الضوئية"
                                desktopHeader={
                                    <TableRow>
                                        <TableHead>المقطع</TableHead>
                                        <TableHead>الحالة</TableHead>
                                        <TableHead>ITU (نحو 2013)</TableHead>
                                        <TableHead>ما نعرفه</TableHead>
                                    </TableRow>
                                }
                                renderDesktopRow={(seg) => (
                                    <TableRow key={seg.id}>
                                        <TableCell className="font-semibold text-foreground">{seg.ar}</TableCell>
                                        <TableCell className="whitespace-nowrap">
                                            <StatusBadge tone={SEGMENT_KIND_META[seg.kind].tone}>
                                                {SEGMENT_KIND_META[seg.kind].short}
                                            </StatusBadge>
                                        </TableCell>
                                        <TableCell className="whitespace-nowrap text-muted-foreground">
                                            {seg.itu === 1 ? 'في الخدمة (2013)' : seg.itu === 2 ? 'مخطط (2013)' : '—'}
                                        </TableCell>
                                        <TableCell className="text-muted-foreground">
                                            <BdiText text={seg.notes} /> <SourceCitations ids={seg.sources} />
                                        </TableCell>
                                    </TableRow>
                                )}
                                renderMobileItem={(seg) => (
                                    <div className="space-y-1.5">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <span className="font-semibold text-foreground">{seg.ar}</span>
                                            <StatusBadge tone={SEGMENT_KIND_META[seg.kind].tone}>
                                                {SEGMENT_KIND_META[seg.kind].short}
                                            </StatusBadge>
                                        </div>
                                        <p className="text-xs text-muted-foreground">
                                            ITU (2013): {seg.itu === 1 ? 'في الخدمة' : seg.itu === 2 ? 'مخطط' : '—'}
                                        </p>
                                        <p className="text-sm text-muted-foreground">
                                            <BdiText text={seg.notes} /> <SourceCitations ids={seg.sources} />
                                        </p>
                                    </div>
                                )}
                            />
                        </TabsContent>

                        <TabsContent value="routes" className="mt-4 space-y-3">
                            <p className="text-sm text-muted-foreground">
                                تتعارض المصادر حول سعة المسار البري التركي: تقول السورية للاتصالات (حزيران 2026) إنه أُعيد تأهيله لسعة حتى 1 تيرابت/ث، بينما يصفه تقرير لتلفزيون سوريا (أيلول 2026) بأنه بسعة أولية 200 غيغابت/ث قابلة للرفع إلى 800.
                            </p>
                            <ResponsiveTable
                                items={INTERNATIONAL_ROUTES}
                                getKey={(route) => route.name}
                                mobileLabel="مسارات الإنترنت الدولية"
                                desktopHeader={
                                    <TableRow>
                                        <TableHead>المسار</TableHead>
                                        <TableHead>النوع</TableHead>
                                        <TableHead>السعة</TableHead>
                                        <TableHead>الحالة</TableHead>
                                    </TableRow>
                                }
                                renderDesktopRow={(route) => (
                                    <TableRow key={route.name}>
                                        <TableCell className="font-semibold text-foreground">{route.name}</TableCell>
                                        <TableCell className="whitespace-nowrap">
                                            <Badge variant="outline">{route.type}</Badge>
                                        </TableCell>
                                        <TableCell className="text-muted-foreground">{route.capacity}</TableCell>
                                        <TableCell className="text-muted-foreground">
                                            <BdiText text={route.status} /> <SourceCitations ids={route.sources} />
                                        </TableCell>
                                    </TableRow>
                                )}
                                renderMobileItem={(route) => (
                                    <div className="space-y-1">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <span className="font-semibold text-foreground">{route.name}</span>
                                            <Badge variant="outline">{route.type}</Badge>
                                        </div>
                                        <p className="text-xs text-muted-foreground">السعة: {route.capacity}</p>
                                        <p className="text-sm text-muted-foreground">
                                            <BdiText text={route.status} /> <SourceCitations ids={route.sources} />
                                        </p>
                                    </div>
                                )}
                            />
                        </TabsContent>

                        <TabsContent value="starlink" className="mt-4 space-y-3">
                            <p className="text-sm text-muted-foreground">
                                <BdiText text="لا توجد خدمة ستارلينك رسمية في سوريا حتى الآن. الأجهزة تُستخدم باشتراكات مسجلة في دول أخرى عبر وسطاء، والحيازة دون ترخيص مخالفة منذ شباط 2025، بينما تفاوض الهيئة الناظمة SpaceX على تشغيل رسمي." />
                            </p>
                            <ResponsiveTable
                                items={STARLINK_TIMELINE}
                                getKey={(item) => `${item.date}-${item.summary.slice(0, 16)}`}
                                mobileLabel="التسلسل الزمني لستارلينك في سوريا"
                                desktopHeader={
                                    <TableRow>
                                        <TableHead className="w-44">التاريخ</TableHead>
                                        <TableHead>ما حدث</TableHead>
                                    </TableRow>
                                }
                                renderDesktopRow={(item) => (
                                    <TableRow key={`${item.date}-${item.summary.slice(0, 16)}`}>
                                        <TableCell className="whitespace-nowrap font-semibold text-foreground">
                                            {item.date}
                                        </TableCell>
                                        <TableCell className="text-muted-foreground">
                                            <BdiText text={item.summary} /> <SourceCitations ids={item.sources} />
                                        </TableCell>
                                    </TableRow>
                                )}
                                renderMobileItem={(item) => (
                                    <div className="space-y-1">
                                        <p className="text-xs font-semibold text-foreground">{item.date}</p>
                                        <p className="text-sm text-muted-foreground">
                                            <BdiText text={item.summary} /> <SourceCitations ids={item.sources} />
                                        </p>
                                    </div>
                                )}
                            />
                        </TabsContent>

                        <TabsContent value="operators" className="mt-4">
                            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                                <div className="space-y-3">
                                    <h3 className="font-display text-lg font-extrabold text-foreground">المشغلون والسوق</h3>
                                    <ResponsiveTable
                                        items={OPERATORS}
                                        getKey={(op) => op.name}
                                        mobileLabel="المشغلون والسوق"
                                        desktopHeader={
                                            <TableRow>
                                                <TableHead className="w-40">المشغل</TableHead>
                                                <TableHead>الوضع نهاية 2026</TableHead>
                                            </TableRow>
                                        }
                                        renderDesktopRow={(op) => (
                                            <TableRow key={op.name}>
                                                <TableCell className="font-semibold text-foreground">
                                                    <BdiText text={op.name} />
                                                </TableCell>
                                                <TableCell className="text-muted-foreground">
                                                    <BdiText text={op.status} /> <SourceCitations ids={op.sources} />
                                                </TableCell>
                                            </TableRow>
                                        )}
                                        renderMobileItem={(op) => (
                                            <div className="space-y-1">
                                                <p className="font-semibold text-foreground">
                                                    <BdiText text={op.name} />
                                                </p>
                                                <p className="text-sm text-muted-foreground">
                                                    <BdiText text={op.status} /> <SourceCitations ids={op.sources} />
                                                </p>
                                            </div>
                                        )}
                                    />
                                </div>

                                <div className="space-y-3">
                                    <h3 className="font-display text-lg font-extrabold text-foreground">محطات 2025–2026</h3>
                                    <div className="rounded-[calc(var(--radius)+4px)] border border-border bg-card p-5">
                                        <ol className="space-y-4 border-s-2 border-border ps-5">
                                            {TIMELINE.map((item, idx) => (
                                                <li key={idx} className="relative">
                                                    <span
                                                        className="absolute -start-[25px] top-1.5 h-2.5 w-2.5 rounded-full bg-primary"
                                                        aria-hidden="true"
                                                    />
                                                    <time className="block text-xs font-bold text-foreground">
                                                        {item.date}
                                                    </time>
                                                    <p className="mt-0.5 text-sm leading-relaxed text-muted-foreground">
                                                        <BdiText text={item.summary} /> <SourceCitations ids={item.sources} />
                                                    </p>
                                                </li>
                                            ))}
                                        </ol>
                                    </div>
                                </div>
                            </div>
                        </TabsContent>
                    </Tabs>
                </section>

                {/* Collapsible Sources List (keeps footer clean while preserving all 47 dated links) */}
                <section dir="rtl">
                    <details className="group rounded-[calc(var(--radius)+4px)] border border-border bg-card">
                        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 p-4 text-sm font-bold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring md:p-5">
                            <span>المصادر والمراجع ({SOURCES.length} مصدرًا بالعربية والإنجليزية والتركية)</span>
                            <ChevronDown
                                className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                                aria-hidden="true"
                            />
                        </summary>
                        <div className="border-t border-border px-5 py-4">
                            <p className="mb-3 text-xs text-muted-foreground">
                                الأرقام كما وردت في المصدر، والتاريخ هو تاريخ النشر.
                            </p>
                            <ol className="grid list-decimal grid-cols-1 gap-x-6 gap-y-2 ps-5 text-xs text-muted-foreground md:grid-cols-2">
                                {SOURCES.map((source) => (
                                    <li key={source.id}>
                                        <a
                                            href={source.url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-1 underline decoration-border underline-offset-2 transition-colors hover:text-foreground"
                                        >
                                            <span>{source.title}</span>
                                            <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                                        </a>
                                    </li>
                                ))}
                            </ol>
                        </div>
                    </details>
                </section>
            </PageBody>
        </MainLayout>
    );
}
