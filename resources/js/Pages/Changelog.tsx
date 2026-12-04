import React, { useMemo, useState } from 'react';
import { Link } from '@inertiajs/react';
import { ArrowLeft, Calendar, ExternalLink, Layers, Sparkles } from 'lucide-react';
import MainLayout from '@/Layouts/MainLayout';
import { PageHeader, PageToolbar, ReaderLayout } from '@/Components/layout';
import { Node } from '@/Components/brand/Node';
import { SectionHeading } from '@/Components/brand/SectionHeading';
import { StatusBadge } from '@/Components/brand/StatusBadge';
import { Card, CardContent } from '@/Components/ui/card';
import { Button } from '@/Components/ui/button';
import { Separator } from '@/Components/ui/separator';
import { Github } from '@/Components/ui/icons';
import { cn } from '@/Lib/utils';
import {
    CHANGELOG_CATEGORY_META,
    CHANGELOG_MONTHS,
    CHANGELOG_STATS,
    type ChangelogCategory,
} from '@/Domain/changelog/data';

type FilterValue = 'all' | ChangelogCategory;

const FILTER_OPTIONS: { value: FilterValue; label: string }[] = [
    { value: 'all', label: 'كل التحديثات' },
    { value: 'milestone', label: 'تحوّلات كبرى' },
    { value: 'feature', label: 'ميزات جديدة' },
    { value: 'improvement', label: 'تحسينات' },
    { value: 'mobile', label: 'تطبيقات الجوال' },
    { value: 'design', label: 'الهوية والتصميم' },
];

const formatNumber = (n: number) => n.toLocaleString('ar-SY-u-nu-latn');

export default function Changelog() {
    const [activeCategory, setActiveCategory] = useState<FilterValue>('all');

    const filteredMonths = useMemo(() => {
        if (activeCategory === 'all') {
            return CHANGELOG_MONTHS;
        }

        return CHANGELOG_MONTHS.map((month) => ({
            ...month,
            entries: month.entries.filter((entry) => entry.category === activeCategory),
        })).filter((month) => month.entries.length > 0);
    }, [activeCategory]);

    const totalVisibleEntries = useMemo(
        () => filteredMonths.reduce((sum, month) => sum + month.entries.length, 0),
        [filteredMonths],
    );

    const toc = (
        <nav
            aria-label="الانتقال حسب المرحلة"
            className="rounded-[calc(var(--radius)+4px)] border border-border bg-card/70 p-4 backdrop-blur-sm"
            dir="rtl"
        >
            <div className="mb-3 flex items-center gap-2 text-xs font-bold text-foreground">
                <Node size="xs" />
                <span>المراحل والأشهر</span>
            </div>
            <ul className="space-y-1">
                {filteredMonths.map((month) => (
                    <li key={month.id}>
                        <a
                            href={`#month-${month.id}`}
                            className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                            <span className="truncate font-medium">{month.label}</span>
                            <span className="shrink-0 tabular-nums text-[11px] opacity-75">
                                {formatNumber(month.entries.length)}
                            </span>
                        </a>
                    </li>
                ))}
            </ul>
            <Separator className="my-3" />
            <a
                href="https://github.com/syrianzone/syrianzone/commits/main"
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-primary transition-colors hover:bg-primary/10"
            >
                <span className="flex items-center gap-1.5">
                    <Github className="h-3.5 w-3.5" aria-hidden="true" />
                    السجل التقني الكامل
                </span>
                <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
            </a>
        </nav>
    );

    return (
        <MainLayout>
            <PageHeader
                width="default"
                divider
                title="سجلّ التحديثات"
                description="رحلة تطوّر المساحة السورية منذ انطلاقها: أبرز الأقسام الجديدة، التحسينات اليومية، والمحطات الكبرى التي أعادت بناء المنصة بلغة بسيطة وواضحة."
                actions={
                    <Button variant="outline" size="sm" asChild className="gap-2">
                        <a
                            href="https://github.com/syrianzone/syrianzone/commits/main"
                            target="_blank"
                            rel="noopener noreferrer"
                        >
                            <Github className="h-4 w-4" aria-hidden="true" />
                            سجلّ GitHub
                        </a>
                    </Button>
                }
            />

            <ReaderLayout toc={toc}>
                <div className="space-y-8" dir="rtl">
                    {/* Compact real-history summary strip */}
                    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
                        <div className="rounded-[calc(var(--radius)+4px)] border border-border bg-card p-4">
                            <p className="text-[13px] text-muted-foreground">آخر تحديث</p>
                            <p className="mt-1.5 font-display text-lg font-extrabold leading-tight text-foreground">
                                {CHANGELOG_STATS.lastUpdatedLabel}
                            </p>
                        </div>
                        <div className="rounded-[calc(var(--radius)+4px)] border border-border bg-card p-4">
                            <p className="text-[13px] text-muted-foreground">مسيرة التطوير</p>
                            <p className="mt-1.5 font-display text-lg font-extrabold leading-tight text-foreground">
                                منذ {CHANGELOG_STATS.startedLabel} ({formatNumber(CHANGELOG_STATS.monthsCount)} شهراً)
                            </p>
                        </div>
                        <div className="rounded-[calc(var(--radius)+4px)] border border-border bg-card p-4">
                            <p className="text-[13px] text-muted-foreground">تحديثات مفتوحة المصدر</p>
                            <p className="mt-1.5 font-display text-lg font-extrabold leading-tight tabular-nums text-foreground">
                                +{formatNumber(CHANGELOG_STATS.totalCommits)} تعديلاً
                            </p>
                        </div>
                    </div>

                    {/* Category filter toolbar */}
                    <PageToolbar
                        className="mb-0"
                        count={
                            <span>
                                عرض {formatNumber(totalVisibleEntries)} محطة وتحديثاً مختاراً من سجلّ المشروع.
                            </span>
                        }
                    >
                        <div
                            className="flex flex-wrap items-center gap-2"
                            role="group"
                            aria-label="تصفية التحديثات حسب النوع"
                        >
                            {FILTER_OPTIONS.map((option) => {
                                const isActive = activeCategory === option.value;
                                return (
                                    <button
                                        key={option.value}
                                        type="button"
                                        aria-pressed={isActive}
                                        onClick={() => setActiveCategory(option.value)}
                                        className={cn(
                                            'inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                            isActive
                                                ? 'border-primary bg-primary text-primary-foreground'
                                                : 'border-border bg-card text-muted-foreground hover:border-primary/40 hover:text-foreground',
                                        )}
                                    >
                                        {isActive && <Node size="xs" className="bg-primary-foreground" />}
                                        <span>{option.label}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </PageToolbar>

                    {/* Timeline by month */}
                    <div className="space-y-10">
                        {filteredMonths.map((month) => (
                            <section
                                key={month.id}
                                id={`month-${month.id}`}
                                aria-labelledby={`heading-${month.id}`}
                                className="scroll-mt-24 space-y-4"
                            >
                                <SectionHeading
                                    id={`heading-${month.id}`}
                                    description={month.subtitle}
                                >
                                    {month.label}
                                </SectionHeading>

                                <div className="relative space-y-4 border-s-2 border-border ps-6">
                                    {month.entries.map((entry) => {
                                        const meta = CHANGELOG_CATEGORY_META[entry.category];
                                        const isMilestone = entry.category === 'milestone';

                                        return (
                                            <article key={entry.id} className="relative">
                                                {/* Saffron Al-Madar node marker centered on the 2px timeline rail */}
                                                <span
                                                    aria-hidden="true"
                                                    className="absolute -start-[calc(1.5rem+9px)] top-5 flex size-4 items-center justify-center rounded-md bg-background"
                                                >
                                                    <Node size={isMilestone ? 'sm' : 'xs'} />
                                                </span>

                                                <Card
                                                    className={cn(
                                                        'transition-colors',
                                                        isMilestone
                                                            ? 'border-sz-node/50 bg-sz-node-soft/25 hover:border-sz-node'
                                                            : 'border-border bg-card hover:border-primary/35',
                                                    )}
                                                >
                                                    <CardContent className="space-y-3 p-4 sm:p-5">
                                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                                            <StatusBadge tone={meta.tone}>
                                                                {meta.label}
                                                            </StatusBadge>
                                                            <time
                                                                dateTime={entry.date}
                                                                className="inline-flex items-center gap-1.5 text-xs text-muted-foreground"
                                                            >
                                                                <Calendar className="h-3.5 w-3.5" aria-hidden="true" />
                                                                {entry.dateLabel}
                                                            </time>
                                                        </div>

                                                        <h3 className="font-display text-lg font-extrabold leading-snug text-foreground">
                                                            {entry.title}
                                                        </h3>

                                                        <p className="text-sm leading-relaxed text-muted-foreground">
                                                            {entry.summary}
                                                        </p>

                                                        {entry.userImpact && (
                                                            <div className="flex items-start gap-2 rounded-lg border border-border/70 bg-background/80 p-3 text-xs leading-relaxed text-foreground">
                                                                <Layers
                                                                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary"
                                                                    aria-hidden="true"
                                                                />
                                                                <p>
                                                                    <strong className="font-semibold">ماذا يعني ذلك لك؟ </strong>
                                                                    {entry.userImpact}
                                                                </p>
                                                            </div>
                                                        )}

                                                        {entry.highlights && entry.highlights.length > 0 && (
                                                            <ul className="space-y-1.5 rounded-lg bg-muted/40 p-3 text-xs leading-relaxed text-foreground/90">
                                                                {entry.highlights.map((item) => (
                                                                    <li key={item} className="flex items-start gap-2">
                                                                        <Node size="xs" className="mt-1.5" />
                                                                        <span>{item}</span>
                                                                    </li>
                                                                ))}
                                                            </ul>
                                                        )}

                                                        {entry.href && entry.ctaLabel && (
                                                            <div className="pt-1">
                                                                <Link
                                                                    href={entry.href}
                                                                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary transition-colors hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                                                >
                                                                    <span>{entry.ctaLabel}</span>
                                                                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                                                                </Link>
                                                            </div>
                                                        )}
                                                    </CardContent>
                                                </Card>
                                            </article>
                                        );
                                    })}
                                </div>
                            </section>
                        ))}
                    </div>

                    {/* Footer note */}
                    <Card className="border-border bg-muted/30">
                        <CardContent className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
                            <div className="space-y-1">
                                <p className="flex items-center gap-2 font-display text-base font-extrabold text-foreground">
                                    <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
                                    المساحة السورية تتطوّر بمساهماتكم
                                </p>
                                <p className="text-xs leading-relaxed text-muted-foreground">
                                    تُضاف التحديثات باستمرار؛ إذا كنت مطوّراً وتريد الاطلاع على التفاصيل التقنية الكاملة، يمكنك متابعة السجلّ المفتوح على GitHub.
                                </p>
                            </div>
                            <Button variant="outline" size="sm" asChild className="shrink-0 gap-2">
                                <Link href="/about">عن المساحة السورية</Link>
                            </Button>
                        </CardContent>
                    </Card>
                </div>
            </ReaderLayout>
        </MainLayout>
    );
}
