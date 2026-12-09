import React, { useMemo, useState } from 'react';
import { ExternalLink, Layers, MapPin, Radio, Satellite, ZoomIn } from 'lucide-react';
import MainLayout from '@/Layouts/MainLayout';
import { PageBody, PageHeader } from '@/Components/layout';
import { SectionHeading } from '@/Components/brand/SectionHeading';
import { ResponsiveTable } from '@/Components/directory/ResponsiveTable';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import { Card, CardContent } from '@/Components/ui/card';
import { TableCell, TableHead, TableRow } from '@/Components/ui/table';
import { cn } from '@/Lib/utils';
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
    TELECOM_KPIS,
    TIMELINE,
    TOWNS,
    type ServiceStatusKey,
    type SourceId,
} from '@/Domain/telecomMap/data';
import { isOnSilkLinkCorridor } from '@/Domain/telecomMap/projection';
import {
    TelecomSvgMap,
    type MapSelection,
    type TelecomLayersState,
} from './TelecomSvgMap';

const LAYER_TOGGLES: readonly { key: keyof TelecomLayersState; label: string }[] = [
    { key: 'status', label: 'حالة الخدمة' },
    { key: 'bb', label: 'العمود الفقري (الفايبر)' },
    { key: 'itu', label: 'بيانات الاتحاد الدولي (ITU)' },
    { key: 'sl', label: 'سيلك لينك (مخطط)' },
    { key: 'routes', label: 'الكابلات الدولية' },
    { key: 'star', label: 'ستارلينك' },
    { key: 'alt', label: 'الشبكات البديلة' },
    { key: 'towns', label: 'المدن والبلدات' },
    { key: 'labels', label: 'أسماء المحافظات' },
];

const SEGMENT_KIND_META = {
    c: { label: 'مؤكد بتقرير عطل أو إصلاح', short: 'مؤكد', badgeClass: 'bg-primary/15 text-primary border-primary/30' },
    i: { label: 'مسار مفترض (غير منشور رسميًا)', short: 'مفترض', badgeClass: 'bg-muted text-muted-foreground border-border' },
    x: { label: 'ربط بري دولي قائم', short: 'دولي قائم', badgeClass: 'bg-info/15 text-info border-info/30' },
} as const;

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
        return (
            <div className="space-y-4">
                <div className="space-y-2">
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>تفاصيل المحافظة</span>
                    </div>
                    <h2 className="font-display text-2xl font-bold text-foreground">{data.ar}</h2>
                    <Badge variant="outline" className={cn('font-medium', meta.badgeClass)}>
                        {meta.label}
                    </Badge>
                </div>

                <dl className="space-y-3 text-sm">
                    <div>
                        <dt className="font-semibold text-foreground">المشغلون</dt>
                        <dd className="mt-1 text-muted-foreground">{data.operators}</dd>
                    </div>
                    <div>
                        <dt className="font-semibold text-foreground">ما تقوله التقارير</dt>
                        <dd className="mt-1">
                            <ul className="list-disc space-y-1.5 ps-5 text-muted-foreground">
                                {data.facts.map((fact, idx) => (
                                    <li key={idx}>{fact}</li>
                                ))}
                            </ul>
                        </dd>
                    </div>
                    <div>
                        <dt className="font-semibold text-foreground">بدائل يستخدمها السكان</dt>
                        <dd className="mt-1 text-muted-foreground">{data.alternatives}</dd>
                    </div>
                </dl>

                {data.sources.length > 0 && (
                    <div className="border-t border-border pt-3 text-xs text-muted-foreground">
                        <span className="me-1.5 font-medium">المصادر:</span>
                        <SourceCitations ids={data.sources} />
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
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                        <Radio className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>مقطع ألياف ضوئية</span>
                    </div>
                    <h2 className="font-display text-xl font-bold text-foreground">{seg.ar}</h2>
                    <Badge variant="outline" className={cn('font-medium', kindMeta.badgeClass)}>
                        {kindMeta.label}
                    </Badge>
                </div>

                <dl className="space-y-3 text-sm">
                    <div>
                        <dt className="font-semibold text-foreground">ما نعرفه</dt>
                        <dd className="mt-1 text-muted-foreground">{seg.notes}</dd>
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
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Satellite className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>الإنترنت الفضائي</span>
                </div>
                <h2 className="font-display text-2xl font-bold text-foreground">ستارلينك: {star.ar}</h2>
                <Badge variant="outline" className="border-info/30 bg-info/15 font-medium text-info">
                    استخدام موثّق دون ترخيص رسمي
                </Badge>
            </div>

            <dl className="space-y-3 text-sm">
                <div>
                    <dt className="font-semibold text-foreground">ما نعرفه</dt>
                    <dd className="mt-1 text-muted-foreground">{star.notes}</dd>
                </div>
                <div>
                    <dt className="font-semibold text-foreground">الوضع القانوني</dt>
                    <dd className="mt-1 text-muted-foreground">
                        الحيازة أو التوزيع دون ترخيص مخالفة منذ شباط 2025، ولا خدمة رسمية حتى الآن رغم المفاوضات مع SpaceX.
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
        for (const [iso, item] of Object.entries(GOVERNORATE_STATUS)) {
            if (iso === 'SY-X01~') continue;
            counts[item.status] += 1;
        }
        return counts;
    }, []);

    const segmentCounts = useMemo(() => {
        return {
            c: FIBER_SEGMENTS.filter((s) => s.kind === 'c').length,
            i: FIBER_SEGMENTS.filter((s) => s.kind === 'i').length,
            x: FIBER_SEGMENTS.filter((s) => s.kind === 'x').length,
        };
    }, []);

    const ituCounts = useMemo(
        () => ({
            O: ITU_SEGMENTS.filter((s) => s.status === 'O').length,
            P: ITU_SEGMENTS.filter((s) => s.status === 'P').length,
        }),
        [],
    );

    const activeZone = MAP_ZONES[zoneIndex] ?? MAP_ZONES[0];

    return (
        <MainLayout>
            <PageHeader
                width="default"
                divider
                title="الاتصالات في سوريا نهاية 2026: شبكة تتعافى في المركز وتتعثر في الشرق والجنوب"
                description="خريطة تفاعلية تجمع ما نشرته مصادر عربية وإنجليزية وتركية عن التغطية الخلوية والإنترنت والكابلات في المحافظات الأربع عشرة. اضغط على أي محافظة أو مقطع ألياف أو نقطة ستارلينك لرؤية التفاصيل والمصادر."
            />

            <PageBody width="default" className="space-y-10 pt-6">
                {/* Headline KPIs */}
                <section aria-label="أرقام رئيسية عن قطاع الاتصالات">
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
                        {TELECOM_KPIS.map((kpi) => (
                            <Card key={kpi.value} className="bg-card">
                                <CardContent className="p-4">
                                    <p className="font-display text-2xl font-extrabold tabular-nums text-foreground">
                                        {kpi.value}
                                    </p>
                                    <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                                        {kpi.label}{' '}
                                        <SourceCitations ids={[kpi.sourceId]} />
                                    </p>
                                </CardContent>
                            </Card>
                        ))}
                    </div>
                </section>

                {/* Interactive Map + Detail Panel */}
                <section aria-label="الخريطة التفاعلية والتفاصيل" className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
                    <Card className="bg-card">
                        <CardContent className="space-y-4 p-4">
                            {/* Layer controls */}
                            <div className="space-y-2.5">
                                <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="طبقات الخريطة">
                                    <span className="me-1 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
                                        <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                                        الطبقات:
                                    </span>
                                    {LAYER_TOGGLES.map((toggle) => (
                                        <Button
                                            key={toggle.key}
                                            type="button"
                                            size="sm"
                                            variant={layers[toggle.key] ? 'default' : 'outline'}
                                            aria-pressed={layers[toggle.key]}
                                            onClick={() => toggleLayer(toggle.key)}
                                            className="h-8 px-2.5 text-xs"
                                        >
                                            {toggle.label}
                                        </Button>
                                    ))}
                                </div>

                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="تكبير منطقة">
                                        <span className="me-1 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
                                            <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
                                            التكبير:
                                        </span>
                                        {MAP_ZONES.map((zone, idx) => (
                                            <Button
                                                key={zone.id}
                                                type="button"
                                                size="sm"
                                                variant={zoneIndex === idx ? 'secondary' : 'outline'}
                                                aria-pressed={zoneIndex === idx}
                                                onClick={() => setZoneIndex(idx)}
                                                className="h-8 px-2.5 text-xs"
                                            >
                                                {zone.label}
                                            </Button>
                                        ))}
                                    </div>

                                    <label className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                                        <span>انتقال سريع لمحافظة:</span>
                                        <select
                                            aria-label="اختيار محافظة لعرض تفاصيلها"
                                            value={selection.kind === 'gov' ? selection.iso : ''}
                                            onChange={(e) => {
                                                if (e.target.value) {
                                                    setSelection({ kind: 'gov', iso: e.target.value });
                                                }
                                            }}
                                            className="h-8 rounded-md border border-input bg-background px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                        >
                                            <option value="" disabled>
                                                اختر محافظة...
                                            </option>
                                            {Object.entries(GOVERNORATE_STATUS)
                                                .filter(([iso]) => iso !== 'SY-X01~')
                                                .map(([iso, item]) => (
                                                    <option key={iso} value={iso}>
                                                        {item.ar}
                                                    </option>
                                                ))}
                                        </select>
                                    </label>
                                </div>
                            </div>

                            {/* SVG Map Canvas */}
                            <div className="overflow-hidden rounded-lg border border-border bg-background/40">
                                <TelecomSvgMap
                                    layers={layers}
                                    zoneBounds={activeZone.bounds}
                                    selection={selection}
                                    onSelect={setSelection}
                                />
                            </div>

                            {/* Legend Grid */}
                            <div className="grid grid-cols-1 gap-4 border-t border-border pt-4 text-xs sm:grid-cols-2 xl:grid-cols-3">
                                {/* Service Status Legend */}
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

                                {/* Fiber Backbone Legend */}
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

                                {/* SilkLink + ITU + Subsea + Points */}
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
                                        <p className="mb-1 flex items-center justify-between font-bold text-foreground">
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

                            <p className="text-xs leading-relaxed text-muted-foreground">
                                التصنيف تقدير تحريري مبني على التقارير المنشورة (شكاوى، انقطاعات، غياب مشغلين)، وليس قياسًا ميدانيًا للتغطية. لا توجد خرائط تغطية رسمية منشورة لكل محافظة.
                            </p>
                        </CardContent>
                    </Card>

                    {/* Sticky Side Detail Panel */}
                    <div
                        role="region"
                        aria-live="polite"
                        aria-label="تفاصيل العنصر المحدد على الخريطة"
                        className="lg:sticky lg:top-20"
                    >
                        <Card className="bg-card">
                            <CardContent className="p-5">
                                <DetailPanel selection={selection} />
                            </CardContent>
                        </Card>
                    </div>
                </section>

                {/* National Fiber Backbone Table */}
                <section className="space-y-4">
                    <SectionHeading description="أوثق مصدر عام هو طبقة شبكات النقل في خرائط الاتحاد الدولي للاتصالات (BBmaps نحو 2013)، وهي قديمة وناقصة لا تشمل الشرق إطلاقًا. لذلك تجمع الخريطة بين المقاطع المؤكدة والمفترضة وطبقة ITU الخام وممرات سيلك لينك التخطيطية.">
                        شبكة الألياف الضوئية الأساسية
                    </SectionHeading>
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
                                    <Badge variant="outline" className={SEGMENT_KIND_META[seg.kind].badgeClass}>
                                        {SEGMENT_KIND_META[seg.kind].short}
                                    </Badge>
                                </TableCell>
                                <TableCell className="whitespace-nowrap text-muted-foreground">
                                    {seg.itu === 1 ? 'في الخدمة (2013)' : seg.itu === 2 ? 'مخطط (2013)' : '—'}
                                </TableCell>
                                <TableCell className="text-muted-foreground">
                                    {seg.notes}{' '}
                                    <SourceCitations ids={seg.sources} />
                                </TableCell>
                            </TableRow>
                        )}
                        renderMobileItem={(seg) => (
                            <div className="space-y-1.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="font-semibold text-foreground">{seg.ar}</span>
                                    <Badge variant="outline" className={SEGMENT_KIND_META[seg.kind].badgeClass}>
                                        {SEGMENT_KIND_META[seg.kind].short}
                                    </Badge>
                                </div>
                                <p className="text-xs text-muted-foreground">
                                    ITU (2013): {seg.itu === 1 ? 'في الخدمة' : seg.itu === 2 ? 'مخطط' : '—'}
                                </p>
                                <p className="text-sm text-muted-foreground">
                                    {seg.notes} <SourceCitations ids={seg.sources} />
                                </p>
                            </div>
                        )}
                    />
                </section>

                {/* Starlink Section */}
                <section className="space-y-4">
                    <SectionHeading description="لا توجد خدمة ستارلينك رسمية في سوريا حتى الآن. الأجهزة تُستخدم باشتراكات مسجلة في دول أخرى عبر وسطاء، والحيازة دون ترخيص مخالفة منذ شباط 2025، بينما تفاوض الهيئة الناظمة SpaceX على تشغيل رسمي.">
                        ستارلينك في سوريا
                    </SectionHeading>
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
                                    {item.summary} <SourceCitations ids={item.sources} />
                                </TableCell>
                            </TableRow>
                        )}
                        renderMobileItem={(item) => (
                            <div className="space-y-1">
                                <p className="text-xs font-semibold text-foreground">{item.date}</p>
                                <p className="text-sm text-muted-foreground">
                                    {item.summary} <SourceCitations ids={item.sources} />
                                </p>
                            </div>
                        )}
                    />
                </section>

                {/* International Routes */}
                <section className="space-y-4">
                    <SectionHeading description="تتعارض المصادر حول سعة المسار البري التركي: تقول السورية للاتصالات (حزيران 2026) إنه أُعيد تأهيله لسعة حتى 1 تيرابت/ث، بينما يصفه تقرير لتلفزيون سوريا (أيلول 2026) بأنه بسعة أولية 200 غيغابت/ث قابلة للرفع إلى 800.">
                        مسارات الإنترنت الدولية
                    </SectionHeading>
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
                                <TableCell className="whitespace-nowrap text-muted-foreground">{route.type}</TableCell>
                                <TableCell className="text-muted-foreground">{route.capacity}</TableCell>
                                <TableCell className="text-muted-foreground">
                                    {route.status} <SourceCitations ids={route.sources} />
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
                                    {route.status} <SourceCitations ids={route.sources} />
                                </p>
                            </div>
                        )}
                    />
                </section>

                {/* Operators & 2025–2026 Timeline */}
                <section className="grid grid-cols-1 gap-8 lg:grid-cols-2">
                    <div className="space-y-4">
                        <SectionHeading>المشغلون والسوق</SectionHeading>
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
                                    <TableCell className="font-semibold text-foreground">{op.name}</TableCell>
                                    <TableCell className="text-muted-foreground">
                                        {op.status} <SourceCitations ids={op.sources} />
                                    </TableCell>
                                </TableRow>
                            )}
                            renderMobileItem={(op) => (
                                <div className="space-y-1">
                                    <p className="font-semibold text-foreground">{op.name}</p>
                                    <p className="text-sm text-muted-foreground">
                                        {op.status} <SourceCitations ids={op.sources} />
                                    </p>
                                </div>
                            )}
                        />
                    </div>

                    <div className="space-y-4">
                        <SectionHeading>محطات 2025–2026</SectionHeading>
                        <Card className="bg-card">
                            <CardContent className="p-5">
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
                                            <p className="mt-0.5 text-sm text-muted-foreground">
                                                {item.summary} <SourceCitations ids={item.sources} />
                                            </p>
                                        </li>
                                    ))}
                                </ol>
                            </CardContent>
                        </Card>
                    </div>
                </section>

                {/* Sources List */}
                <section className="space-y-4">
                    <SectionHeading description="بُحث بالعربية والإنجليزية والتركية. الأرقام كما وردت في المصدر، والتاريخ هو تاريخ النشر.">
                        المصادر
                    </SectionHeading>
                    <Card className="bg-card">
                        <CardContent className="p-5">
                            <ol className="list-decimal space-y-2 ps-5 text-sm text-muted-foreground">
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
                        </CardContent>
                    </Card>
                </section>
            </PageBody>
        </MainLayout>
    );
}
