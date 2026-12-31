import { useEffect, useMemo, useState } from 'react';
import { Link } from '@inertiajs/react';
import { ArrowLeft, ExternalLink } from 'lucide-react';
import MainLayout from '@/Layouts/MainLayout';
import { PageShell } from '@/Components/layout';
import {
    Accordion,
    AccordionContent,
    AccordionItem,
    AccordionTrigger,
} from '@/Components/ui/accordion';
import { Badge } from '@/Components/ui/badge';
import { Card, CardContent } from '@/Components/ui/card';
import { formatGovtDate } from '@/Domain/govtcvs/constants';
import {
    MINISTRY_STATUS_LABELS,
    type MinistriesIndexProps,
} from '@/Domain/ministries/types';
import { GovernmentTimeline } from './_components/GovernmentTimeline';
import { MinistriesExplorer } from './_components/MinistriesExplorer';

export default function MinistriesIndex({
    meta,
    eras = [],
    restructurings = [],
    all_ministries = [],
    stats,
}: MinistriesIndexProps) {
    const historical_ministries = useMemo(
        () => all_ministries.filter((m) => m.kind === 'ministry' && m.status !== 'current'),
        [all_ministries],
    );

    const [timelineOpen, setTimelineOpen] = useState(false);
    const [historicalOpen, setHistoricalOpen] = useState(false);

    // Shared links to #government-timeline or #historical-ministries open their folded panels.
    useEffect(() => {
        const sync = () => {
            if (window.location.hash === '#government-timeline') setTimelineOpen(true);
            if (window.location.hash === '#historical-ministries') setHistoricalOpen(true);
        };
        sync();
        window.addEventListener('hashchange', sync);
        return () => window.removeEventListener('hashchange', sync);
    }, []);

    return (
        <MainLayout>
            <div className="min-h-dvh bg-background">
                <PageShell className="space-y-5 pb-14 pt-4 max-md:px-3 md:space-y-6">
                    {/* 1. Unified Central Stage: Current Cabinet (Presidency + 24 Ministries + 5 Sovereign Bodies) & Interactive Flow Timeline */}
                    <MinistriesExplorer
                        eras={eras}
                        restructurings={restructurings}
                        ministries={all_ministries}
                        stats={stats}
                    />

                    {/* 2. Folded Archival Reference Panels (like /house; SSR-complete via native <details>) */}
                    <div className="space-y-3">
                        <section
                            id="government-timeline"
                            aria-labelledby="timeline-heading"
                            className="scroll-mt-20 [content-visibility:auto] [contain-intrinsic-size:auto_100px]"
                        >
                            <Accordion
                                type="single"
                                value={timelineOpen ? 'timeline' : ''}
                                onValueChange={(v) => setTimelineOpen(v === 'timeline')}
                            >
                                <AccordionItem
                                    value="timeline"
                                    className="rounded-2xl border-border/80"
                                >
                                    <AccordionTrigger className="px-4 py-3.5 sm:px-6 sm:py-4">
                                        <div className="min-w-0 flex-1 space-y-0.5">
                                            <h2
                                                id="timeline-heading"
                                                className="font-display text-base font-extrabold text-foreground sm:text-lg"
                                            >
                                                السجل التفصيلي للحكومة السورية عبر المراحل الأربع
                                            </h2>
                                            <p className="text-xs font-normal text-muted-foreground">
                                                التعيينات والمراسيم والوزراء المستمرون منذ أيلول{' '}
                                                <span dir="ltr" className="tabular-nums">
                                                    2024
                                                </span>{' '}
                                                حتى التشكيل الحالي
                                            </p>
                                        </div>
                                        <Badge
                                            variant="secondary"
                                            className="hidden shrink-0 text-[11px] tabular-nums sm:inline-flex"
                                        >
                                            {eras.length} مراحل
                                        </Badge>
                                    </AccordionTrigger>
                                    <AccordionContent className="space-y-0 border-t border-border/70 p-0 text-foreground animate-none">
                                        <GovernmentTimeline
                                            eras={eras}
                                            ministries={all_ministries}
                                            restructurings={restructurings}
                                        />
                                    </AccordionContent>
                                </AccordionItem>
                            </Accordion>
                        </section>

                        <section
                            id="historical-ministries"
                            aria-labelledby="historical-heading"
                            className="scroll-mt-20 [content-visibility:auto] [contain-intrinsic-size:auto_100px]"
                        >
                            <Accordion
                                type="single"
                                value={historicalOpen ? 'historical' : ''}
                                onValueChange={(v) => setHistoricalOpen(v === 'historical')}
                            >
                                <AccordionItem
                                    value="historical"
                                    className="rounded-2xl border-border/80"
                                >
                                    <AccordionTrigger className="px-4 py-3.5 sm:px-6 sm:py-4">
                                        <div className="min-w-0 flex-1 space-y-0.5">
                                            <h2
                                                id="historical-heading"
                                                className="font-display text-base font-extrabold text-foreground sm:text-lg"
                                            >
                                                الوزارات والمناصب التاريخية (مُدمجة أو مُقسّمة أو مُلغاة)
                                            </h2>
                                            <p className="text-xs font-normal text-muted-foreground">
                                                حافظات وزارية ومناصب تنفيذية أُعيد هيكلتها خلال عامي{' '}
                                                <span dir="ltr" className="tabular-nums">
                                                    2025–2026
                                                </span>{' '}
                                                مع توثيق شاغليها والوزارات التي خلفتها
                                            </p>
                                        </div>
                                        <Badge
                                            variant="secondary"
                                            className="hidden shrink-0 text-[11px] tabular-nums sm:inline-flex"
                                        >
                                            {historical_ministries.length} حقائب
                                        </Badge>
                                    </AccordionTrigger>
                                    <AccordionContent className="border-t border-border/70 p-4 text-foreground animate-none sm:p-6">
                                        <ul
                                            className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3"
                                            role="list"
                                        >
                                            {historical_ministries.map((m) => (
                                                <li key={m.slug}>
                                                    <Card className="flex h-full flex-col justify-between border-border/75 bg-background/80 transition-colors hover:border-primary/40 hover:bg-background">
                                                        <CardContent className="flex flex-1 flex-col justify-between gap-3 p-4 sm:p-5">
                                                            <div className="space-y-2">
                                                                <div className="flex items-start justify-between gap-2">
                                                                    <h3 className="text-sm font-bold text-foreground sm:text-base">
                                                                        <Link
                                                                            href={`/ministries/${m.slug}`}
                                                                            className="hover:text-primary hover:underline"
                                                                        >
                                                                            {m.name_ar}
                                                                        </Link>
                                                                    </h3>
                                                                    <Badge
                                                                        variant="outline"
                                                                        className="shrink-0 text-xs"
                                                                    >
                                                                        {
                                                                            MINISTRY_STATUS_LABELS[
                                                                                m.status
                                                                            ]
                                                                        }
                                                                    </Badge>
                                                                </div>
                                                                {m.lineage_summary_ar && (
                                                                    <p className="text-xs leading-relaxed text-muted-foreground">
                                                                        {m.lineage_summary_ar}
                                                                    </p>
                                                                )}
                                                            </div>

                                                            <div className="space-y-2 border-t border-border/65 pt-3 text-xs">
                                                                {m.successors.length > 0 && (
                                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                                        <span className="text-muted-foreground">
                                                                            خلفتها:
                                                                        </span>
                                                                        {m.successors.map((succ) => (
                                                                            <Link
                                                                                key={succ.slug}
                                                                                href={`/ministries/${succ.slug}`}
                                                                                className="inline-flex min-h-6 items-center font-semibold text-primary hover:underline"
                                                                            >
                                                                                {succ.name_ar}
                                                                            </Link>
                                                                        ))}
                                                                    </div>
                                                                )}
                                                                <Link
                                                                    href={`/ministries/${m.slug}`}
                                                                    className="inline-flex min-h-9 items-center gap-1 font-semibold text-primary hover:underline"
                                                                >
                                                                    <span>
                                                                        عرض سجل الوزراء والتاريخ
                                                                    </span>
                                                                    <ArrowLeft
                                                                        className="h-3.5 w-3.5"
                                                                        aria-hidden="true"
                                                                    />
                                                                </Link>
                                                            </div>
                                                        </CardContent>
                                                    </Card>
                                                </li>
                                            ))}
                                        </ul>
                                    </AccordionContent>
                                </AccordionItem>
                            </Accordion>
                        </section>
                    </div>

                    {/* Attribution Footer */}
                    <footer className="space-y-2 rounded-2xl border border-border/80 bg-muted/25 p-5 text-xs text-muted-foreground">
                        <p className="font-semibold text-foreground">المصادر والتوثيق</p>
                        <p className="leading-relaxed">
                            يستند سجل التشكيلات الوزارية والخط الزمني والمراسيم إلى بيانات{' '}
                            <a
                                href={meta.source_url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-semibold text-primary underline underline-offset-2 hover:no-underline"
                            >
                                <span>{meta.source_name_ar}</span>
                                <ExternalLink className="h-3 w-3" aria-hidden="true" />
                            </a>{' '}
                            المتكاملة مع قاعدة السير الذاتية للمسؤولين ودليل الحسابات والتطبيقات
                            الرسمية في المساحة السورية.
                        </p>
                        {meta.updated_at && (
                            <p>
                                آخر تحديث لبيانات المرجع:{' '}
                                <time
                                    dateTime={meta.updated_at}
                                    className="tabular-nums font-medium text-foreground"
                                >
                                    {formatGovtDate(meta.updated_at)}
                                </time>
                            </p>
                        )}
                    </footer>
                </PageShell>
            </div>
        </MainLayout>
    );
}
