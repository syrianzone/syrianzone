import React, { useMemo, useState } from 'react';
import { Link } from '@inertiajs/react';
import {
    AlertTriangle,
    ArrowRight,
    Building2,
    CheckCircle2,
    ExternalLink,
    Globe,
    Smartphone,
    Wrench,
} from 'lucide-react';
import MainLayout from '@/Layouts/MainLayout';
import { CardGrid, EmptyState, PageBody, PageHeader, SplitLayout } from '@/Components/layout';
import { SectionHeading } from '@/Components/brand/SectionHeading';
import { Alert, AlertDescription, AlertTitle } from '@/Components/ui/alert';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/Components/ui/card';
import { FilterChip } from '@/Components/ui/filter-chip';
import {
    formatGovWebRatingTitle,
    formatResponseMs,
    GOVWEB_AXIS_META,
    GOVWEB_CATEGORY_LABELS,
    GOVWEB_DEFUNCT_MINISTRY_LABELS,
    GOVWEB_HEALTH_META,
    GOVWEB_RULE_STATUS_META,
    GOVWEB_UNRATED_LABEL,
    govWebFlagLabel,
    scoreBadgeVariant,
    scoreBarClass,
    scoreToneClass,
} from '@/Domain/govweb/constants';
import type {
    GovWebRuleBreakdownItem,
    GovWebRuleStatus,
    GovWebShowPayload,
} from '@/Domain/govweb/types';
import { formatGregorianSyrianShort, formatSyrianDateTime } from '@/Lib/syrian-date';
import { cn } from '@/Lib/utils';

const VANTAGE_LABELS: Record<string, string> = {
    external: 'خارجي',
    syria: 'من داخل سوريا',
    combined: 'مدمج',
};

type RuleFilter = 'all' | 'issues' | GovWebRuleStatus;

export default function GovWebShow({
    guide,
    axes,
    site,
    latest_audit,
    rule_breakdown,
    history,
    related_links,
}: GovWebShowPayload) {
    const [ruleFilter, setRuleFilter] = useState<RuleFilter>('all');
    const healthMeta = GOVWEB_HEALTH_META[site.latest_health_status];
    const ratingTitle = formatGovWebRatingTitle(site.name_ar);
    const defunctContext = site.ministry_context?.is_defunct ? site.ministry_context : null;
    const defunctLabel = defunctContext
        ? (GOVWEB_DEFUNCT_MINISTRY_LABELS[defunctContext.status] ?? 'جهة سابقة')
        : null;

    const statusCounts = useMemo(() => {
        const counts = {
            pass: 0,
            warn: 0,
            fail: 0,
            unverified: 0,
            na: 0,
        };
        for (const r of rule_breakdown) {
            counts[r.status] += 1;
        }
        return counts;
    }, [rule_breakdown]);

    const issuesCount = statusCounts.fail + statusCounts.warn;

    const filteredRules = useMemo(() => {
        if (ruleFilter === 'all') return rule_breakdown;
        if (ruleFilter === 'issues') {
            return rule_breakdown.filter((r) => r.status === 'fail' || r.status === 'warn');
        }
        return rule_breakdown.filter((r) => r.status === ruleFilter);
    }, [rule_breakdown, ruleFilter]);

    const groupedRules = useMemo(() => {
        return axes
            .map((axis) => ({
                axis,
                items: filteredRules.filter((item) => item.axis === axis.key),
            }))
            .filter((group) => group.items.length > 0);
    }, [axes, filteredRules]);

    const asideContent = (
        <>
            {/* Technical Snapshot */}
            <Card>
                <CardHeader className="pb-3">
                    <CardTitle className="text-base">البطاقة التقنية</CardTitle>
                    <CardDescription>ملخص آخر فحص آلي للموقع</CardDescription>
                </CardHeader>
                <CardContent className="p-0">
                    <dl className="divide-y divide-border text-sm">
                        <div className="flex items-center justify-between gap-2 px-5 py-3">
                            <dt className="text-muted-foreground">رمز HTTP</dt>
                            <dd dir="ltr" className="font-mono font-semibold tabular-nums text-foreground">
                                {site.latest_http_status ?? '—'}
                            </dd>
                        </div>
                        <div className="flex items-center justify-between gap-2 px-5 py-3">
                            <dt className="text-muted-foreground">زمن الاستجابة</dt>
                            <dd className="font-semibold tabular-nums text-info">
                                {formatResponseMs(site.latest_response_time_ms)}
                            </dd>
                        </div>
                        <div className="flex items-start justify-between gap-2 px-5 py-3">
                            <dt className="text-muted-foreground">شهادة TLS</dt>
                            <dd className="text-end">
                                <span
                                    className={cn(
                                        'font-semibold',
                                        latest_audit?.tls_valid === true
                                            ? 'text-success'
                                            : latest_audit?.tls_valid === false
                                              ? 'text-destructive'
                                              : 'text-muted-foreground',
                                    )}
                                >
                                    {latest_audit?.tls_valid === true
                                        ? 'صالحة'
                                        : latest_audit?.tls_valid === false
                                          ? 'غير صالحة'
                                          : '—'}
                                </span>
                                {latest_audit?.tls_expires_at && (
                                    <span className="mt-0.5 block text-xs text-muted-foreground">
                                        تنتهي {formatGregorianSyrianShort(latest_audit.tls_expires_at)}
                                    </span>
                                )}
                            </dd>
                        </div>
                        <div className="flex items-center justify-between gap-2 px-5 py-3">
                            <dt className="text-muted-foreground">مخالفات axe-core</dt>
                            <dd
                                className={cn(
                                    'font-semibold tabular-nums',
                                    latest_audit?.axe_violations_count === 0
                                        ? 'text-success'
                                        : latest_audit?.axe_violations_count
                                          ? 'text-warning'
                                          : 'text-muted-foreground',
                                )}
                            >
                                {latest_audit?.axe_violations_count !== null &&
                                latest_audit?.axe_violations_count !== undefined
                                    ? String(latest_audit.axe_violations_count)
                                    : '—'}
                            </dd>
                        </div>
                        {latest_audit && (
                            <>
                                <div className="flex items-center justify-between gap-2 px-5 py-3">
                                    <dt className="text-muted-foreground">آخر فحص</dt>
                                    <dd className="text-end text-xs font-medium text-foreground">
                                        <time dateTime={latest_audit.checked_at}>
                                            {formatSyrianDateTime(latest_audit.checked_at)}
                                        </time>
                                    </dd>
                                </div>
                                <div className="flex items-center justify-between gap-2 px-5 py-3">
                                    <dt className="text-muted-foreground">نقطة الرصد</dt>
                                    <dd className="text-xs font-medium text-foreground">
                                        {VANTAGE_LABELS[latest_audit.vantage] ?? latest_audit.vantage}
                                    </dd>
                                </div>
                                {latest_audit.final_url && latest_audit.final_url !== site.url && (
                                    <div className="grid gap-1 px-5 py-3">
                                        <dt className="text-xs text-muted-foreground">الرابط النهائي بعد التحويل</dt>
                                        <dd dir="ltr" className="truncate font-mono text-xs text-foreground">
                                            {latest_audit.final_url}
                                        </dd>
                                    </div>
                                )}
                            </>
                        )}
                    </dl>
                </CardContent>
            </Card>

            {/* Monthly History */}
            {history.length > 0 && (
                <Card>
                    <CardHeader className="pb-3">
                        <CardTitle className="text-base">السجل الشهري ({history.length})</CardTitle>
                        <CardDescription>تطوّر درجة الامتثال عبر الدورات</CardDescription>
                    </CardHeader>
                    <CardContent className="divide-y divide-border p-0">
                        {history.map((entry) => {
                            const meta = GOVWEB_HEALTH_META[entry.health_status];
                            return (
                                <div key={entry.id} className="grid gap-1.5 px-5 py-3">
                                    <div className="flex items-center justify-between gap-2">
                                        <span dir="ltr" className="font-mono text-xs font-semibold text-foreground">
                                            {entry.run_month}
                                        </span>
                                        <span
                                            className={cn(
                                                'font-display text-sm font-bold tabular-nums',
                                                scoreToneClass(entry.overall_score),
                                            )}
                                        >
                                            {entry.overall_score !== null ? `${entry.overall_score}%` : GOVWEB_UNRATED_LABEL}
                                        </span>
                                    </div>
                                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                                        <div
                                            className={cn('h-full rounded-full', scoreBarClass(entry.overall_score))}
                                            style={{ width: `${entry.overall_score ?? 0}%` }}
                                        />
                                    </div>
                                    <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                                        <Badge variant={meta.badgeVariant} className="text-[11px]">
                                            {meta.labelAr}
                                        </Badge>
                                        <span className="tabular-nums">
                                            {formatResponseMs(entry.response_time_ms)}
                                        </span>
                                    </div>
                                </div>
                            );
                        })}
                    </CardContent>
                </Card>
            )}

            {/* Related Directory Links */}
            <Card>
                <CardHeader className="pb-3">
                    <CardTitle className="text-base">روابط ذات صلة</CardTitle>
                </CardHeader>
                <CardContent className="grid gap-2">
                    <Button asChild variant="default" size="sm" className="w-full justify-between">
                        <a href={site.url} target="_blank" rel="noopener noreferrer">
                            <span>زيارة الموقع الرسمي</span>
                            <ExternalLink className="size-3.5" aria-hidden="true" />
                        </a>
                    </Button>
                    {related_links.ministry_url && (
                        <Button asChild variant="outline" size="sm" className="w-full justify-start gap-2">
                            <Link href={related_links.ministry_url} prefetch>
                                <Building2 className="size-3.5" aria-hidden="true" />
                                <span>صفحة الوزارة في الدليل</span>
                            </Link>
                        </Button>
                    )}
                    {related_links.syofficial_url && (
                        <Button asChild variant="outline" size="sm" className="w-full justify-start gap-2">
                            <Link href={related_links.syofficial_url} prefetch>
                                <Globe className="size-3.5" aria-hidden="true" />
                                <span>الحسابات الرسمية الموثّقة</span>
                            </Link>
                        </Button>
                    )}
                    {related_links.gov_app_url && (
                        <Button asChild variant="outline" size="sm" className="w-full justify-start gap-2">
                            <Link href={related_links.gov_app_url} prefetch>
                                <Smartphone className="size-3.5" aria-hidden="true" />
                                <span>التطبيق الحكومي المرتبط</span>
                            </Link>
                        </Button>
                    )}
                    <Button asChild variant="ghost" size="sm" className="w-full justify-start gap-2 text-muted-foreground">
                        <Link href="/gov-web" prefetch>
                            <ArrowRight className="size-3.5" aria-hidden="true" />
                            <span>العودة إلى مرصد المواقع</span>
                        </Link>
                    </Button>
                </CardContent>
            </Card>
        </>
    );

    return (
        <MainLayout>
            <div dir="rtl">
                <PageHeader
                    breadcrumbs={[
                        { label: 'الرئيسية', href: '/' },
                        { label: 'مرصد المواقع الحكومية', href: '/gov-web' },
                        { label: ratingTitle },
                    ]}
                    title={ratingTitle}
                    subtitle={site.name_en ?? undefined}
                    meta={
                        <>
                            <Badge variant={healthMeta.badgeVariant}>{healthMeta.labelAr}</Badge>
                            <Badge variant="outline">{GOVWEB_CATEGORY_LABELS[site.category]}</Badge>
                            {defunctLabel && <Badge variant="warning">{defunctLabel}</Badge>}
                            {site.is_gov_sy ? (
                                <Badge variant="saffron">نطاق رسمي .gov.sy</Badge>
                            ) : (
                                <Badge variant="warning">نطاق غير .gov.sy</Badge>
                            )}
                            <span dir="ltr" className="font-mono text-xs text-muted-foreground">
                                {site.canonical_host}
                            </span>
                        </>
                    }
                    actions={
                        <div className="flex flex-wrap items-center gap-2">
                            <Button asChild variant="default" size="sm" className="gap-1.5">
                                <a href={site.url} target="_blank" rel="noopener noreferrer">
                                    <span>زيارة الموقع</span>
                                    <ExternalLink className="size-3.5" aria-hidden="true" />
                                </a>
                            </Button>
                            {related_links.ministry_url && (
                                <Button asChild variant="outline" size="sm" className="gap-1.5">
                                    <Link href={related_links.ministry_url} prefetch>
                                        <Building2 className="size-3.5" aria-hidden="true" />
                                        <span>صفحة الوزارة</span>
                                    </Link>
                                </Button>
                            )}
                        </div>
                    }
                    divider
                />

                <PageBody className="pt-6">
                    <SplitLayout side="end" sticky aside={asideContent}>
                        {/* Score Hero & Notes */}
                        <section aria-labelledby="site-score-summary" className="grid gap-4">
                            <h2 id="site-score-summary" className="sr-only">
                                ملخص درجة الامتثال والحالة التقنية
                            </h2>

                            {defunctContext && (
                                <Alert variant="warning" role="note">
                                    <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                                    <div className="grid gap-1.5">
                                        <AlertTitle className="text-sm">
                                            سياق مؤسسي: {defunctLabel}
                                        </AlertTitle>
                                        <AlertDescription className="grid gap-2 text-xs leading-relaxed">
                                            <p>
                                                {defunctContext.lineage_summary_ar ??
                                                    'يعود هذا النطاق إلى وزارة أو جهة أُعيدت هيكلتها ضمن التشكيل الحكومي الحالي، ويستمر رصده تقنياً لتتبّع استمرارية الخدمات والتحويلات.'}
                                            </p>
                                            {defunctContext.successors.length > 0 && (
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <span className="font-semibold text-foreground">الجهة الحالية البديلة:</span>
                                                    {defunctContext.successors.map((succ) => (
                                                        <Link
                                                            key={succ.slug}
                                                            href={succ.url}
                                                            prefetch
                                                            className="font-semibold text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary"
                                                        >
                                                            {succ.name_ar}
                                                        </Link>
                                                    ))}
                                                </div>
                                            )}
                                        </AlertDescription>
                                    </div>
                                </Alert>
                            )}

                            <Card>
                                <CardContent className="flex flex-col gap-5 p-6 sm:flex-row sm:items-center sm:justify-between">
                                    <div>
                                        <span className="text-xs font-medium text-muted-foreground">
                                            النتيجة الإجمالية للامتثال
                                        </span>
                                        <div
                                            className={cn(
                                                'mt-1.5 font-display font-extrabold leading-none tabular-nums',
                                                site.latest_score !== null ? 'text-5xl' : 'text-3xl',
                                                scoreToneClass(site.latest_score),
                                            )}
                                        >
                                            {site.latest_score ?? GOVWEB_UNRATED_LABEL}
                                            {site.latest_score !== null && (
                                                <span className="ms-1 text-lg font-normal text-muted-foreground">
                                                    /100
                                                </span>
                                            )}
                                        </div>
                                        {site.latest_automated_score !== null && (
                                            <p className="mt-2 text-xs text-muted-foreground">
                                                الفحص الآلي فقط:{' '}
                                                <strong className="tabular-nums text-foreground">
                                                    {site.latest_automated_score}/100
                                                </strong>
                                            </p>
                                        )}
                                    </div>

                                    <div className="flex flex-wrap gap-1.5 text-xs">
                                        <Badge variant="success" className="tabular-nums">
                                            {statusCounts.pass} مطابق
                                        </Badge>
                                        <Badge variant="warning" className="tabular-nums">
                                            {statusCounts.warn} تنبيه
                                        </Badge>
                                        <Badge variant="destructive" className="tabular-nums">
                                            {statusCounts.fail} غير مطابق
                                        </Badge>
                                        {statusCounts.unverified > 0 && (
                                            <Badge variant="outline" className="tabular-nums">
                                                {statusCounts.unverified} {GOVWEB_RULE_STATUS_META.unverified.labelAr}
                                            </Badge>
                                        )}
                                    </div>
                                </CardContent>
                            </Card>

                            {(latest_audit?.notes_ar || site.notes_ar) && (
                                <Alert variant="default" role="note">
                                    <AlertDescription>
                                        {latest_audit?.notes_ar ?? site.notes_ar}
                                    </AlertDescription>
                                </Alert>
                            )}

                            {latest_audit && latest_audit.soft_404_flags.length > 0 && (
                                <Alert variant="warning" role="note">
                                    <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                                    <div className="grid gap-1.5">
                                        <AlertTitle className="text-xs">ملاحظات المحتوى والاتصال</AlertTitle>
                                        <AlertDescription className="flex flex-wrap items-center gap-1.5">
                                            {latest_audit.soft_404_flags.map((flag) => (
                                                <Badge key={flag} variant="warning">
                                                    {govWebFlagLabel(flag)}
                                                </Badge>
                                            ))}
                                        </AlertDescription>
                                    </div>
                                </Alert>
                            )}
                        </section>

                        {/* 4-Axis Breakdown (2x2 grid in main column) */}
                        {latest_audit?.axis_scores && (
                            <section aria-labelledby="axis-breakdown-heading" className="grid gap-3.5 pt-2">
                                <SectionHeading id="axis-breakdown-heading">
                                    درجات المحاور الأربعة
                                </SectionHeading>
                                <CardGrid columns={2}>
                                    {axes.map((axis) => {
                                        const score = latest_audit?.axis_scores?.[axis.key] ?? null;
                                        return (
                                            <Card key={axis.key}>
                                                <CardHeader className="pb-2">
                                                    <CardDescription>{axis.label_ar}</CardDescription>
                                                    <CardTitle
                                                        className={cn(
                                                            'font-display text-3xl tabular-nums',
                                                            scoreToneClass(score),
                                                        )}
                                                    >
                                                        {score !== null ? `${score}%` : '—'}
                                                    </CardTitle>
                                                </CardHeader>
                                                <CardContent className="grid gap-2">
                                                    <div
                                                        role="progressbar"
                                                        aria-label={axis.label_ar}
                                                        aria-valuenow={score ?? 0}
                                                        aria-valuemin={0}
                                                        aria-valuemax={100}
                                                        className="h-2 w-full overflow-hidden rounded-full bg-muted"
                                                    >
                                                        <div
                                                            className={cn('h-full rounded-full', scoreBarClass(score))}
                                                            style={{ width: `${score ?? 0}%` }}
                                                        />
                                                    </div>
                                                    <p className="text-xs text-muted-foreground">
                                                        {GOVWEB_AXIS_META[axis.key].descriptionAr}
                                                    </p>
                                                </CardContent>
                                            </Card>
                                        );
                                    })}
                                </CardGrid>
                            </section>
                        )}

                        {/* Actionable Developer Compliance & Remediation Report */}
                        <section aria-labelledby="remediation-heading" className="grid gap-4 pt-2">
                            <SectionHeading
                                id="remediation-heading"
                                description={
                                    <>
                                        مفصّل حسب{' '}
                                        <a
                                            href={guide.pdf_url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="inline-flex items-center gap-1 font-semibold text-primary underline decoration-primary/40 underline-offset-4 hover:decoration-primary"
                                        >
                                            <span>«{guide.title_ar}» (الإصدار {guide.version} — PDF)</span>
                                            <ExternalLink className="size-3.5" aria-hidden="true" />
                                        </a>{' '}
                                        المنشور على{' '}
                                        <a
                                            href={guide.official_url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="underline decoration-muted-foreground/50 underline-offset-4 hover:text-foreground"
                                        >
                                            موقع الهيئة الوطنية لخدمات تقانة المعلومات (NAITS)
                                        </a>
                                        ، مع توصيات إصلاح عملية لكل بند غير مطابق أو عليه تنبيه.
                                    </>
                                }
                            >
                                تقرير المطابقة والإصلاح للمطورين
                            </SectionHeading>

                            {rule_breakdown.length > 0 && (
                                <div
                                    role="group"
                                    aria-label="تصفية بنود التقرير حسب النتيجة"
                                    className="flex flex-wrap items-center gap-1.5"
                                >
                                    <FilterChip
                                        active={ruleFilter === 'all'}
                                        onClick={() => setRuleFilter('all')}
                                    >
                                        كل البنود ({rule_breakdown.length})
                                    </FilterChip>
                                    {issuesCount > 0 && (
                                        <FilterChip
                                            active={ruleFilter === 'issues'}
                                            activeVariant="destructive"
                                            onClick={() => setRuleFilter('issues')}
                                        >
                                            تحتاج إصلاحاً ({issuesCount})
                                        </FilterChip>
                                    )}
                                    <FilterChip
                                        active={ruleFilter === 'fail'}
                                        activeVariant="destructive"
                                        onClick={() => setRuleFilter('fail')}
                                    >
                                        غير مطابق ({statusCounts.fail})
                                    </FilterChip>
                                    <FilterChip
                                        active={ruleFilter === 'warn'}
                                        activeVariant="secondary"
                                        onClick={() => setRuleFilter('warn')}
                                    >
                                        تنبيه ({statusCounts.warn})
                                    </FilterChip>
                                    <FilterChip
                                        active={ruleFilter === 'pass'}
                                        activeVariant="success"
                                        onClick={() => setRuleFilter('pass')}
                                    >
                                        مطابق ({statusCounts.pass})
                                    </FilterChip>
                                    {statusCounts.unverified > 0 && (
                                        <FilterChip
                                            active={ruleFilter === 'unverified'}
                                            onClick={() => setRuleFilter('unverified')}
                                        >
                                            {GOVWEB_RULE_STATUS_META.unverified.labelAr} ({statusCounts.unverified})
                                        </FilterChip>
                                    )}
                                </div>
                            )}

                            {rule_breakdown.length === 0 ? (
                                <EmptyState
                                    icon={<CheckCircle2 className="size-10" aria-hidden="true" />}
                                    title="لم يُسجّل فحص لهذا الموقع بعد"
                                    description="سيظهر تقرير المطابقة التفصيلي فور تنفيذ أول دورة فحص شهرية."
                                />
                            ) : groupedRules.length === 0 ? (
                                <EmptyState
                                    icon={<CheckCircle2 className="size-10" aria-hidden="true" />}
                                    title="لا توجد بنود في هذا التصنيف"
                                    description="جرّب اختيار تصنيف آخر أو عرض جميع البنود."
                                    action={
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            onClick={() => setRuleFilter('all')}
                                        >
                                            عرض كل البنود
                                        </Button>
                                    }
                                />
                            ) : (
                                <div className="grid gap-5">
                                    {groupedRules.map(({ axis, items }) => {
                                        const axisScore = latest_audit?.axis_scores?.[axis.key] ?? null;
                                        return (
                                            <Card key={axis.key}>
                                                <CardHeader className="pb-3">
                                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                                        <div>
                                                            <CardTitle className="text-lg">{axis.label_ar}</CardTitle>
                                                            <CardDescription>
                                                                {GOVWEB_AXIS_META[axis.key].descriptionAr}
                                                            </CardDescription>
                                                        </div>
                                                        <Badge variant={scoreBadgeVariant(axisScore)} className="tabular-nums">
                                                            {axisScore !== null ? `${axisScore}/100` : GOVWEB_UNRATED_LABEL}
                                                        </Badge>
                                                    </div>
                                                </CardHeader>
                                                <CardContent className="divide-y divide-border p-0">
                                                    {items.map((rule: GovWebRuleBreakdownItem) => {
                                                        const statusMeta = GOVWEB_RULE_STATUS_META[rule.status];
                                                        const needsFix = rule.status === 'fail' || rule.status === 'warn';
                                                        return (
                                                            <article key={rule.id} className="grid gap-2 px-6 py-4">
                                                                <div className="flex flex-wrap items-start justify-between gap-2">
                                                                    <div className="flex flex-wrap items-center gap-2">
                                                                        <Badge variant="outline" className="font-mono text-[11px]">
                                                                            بند {rule.clause}
                                                                        </Badge>
                                                                        <h3 className="font-semibold text-foreground">
                                                                            {rule.title_ar}
                                                                        </h3>
                                                                    </div>
                                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                                        <Badge variant="secondary" className="text-[11px]">
                                                                            {rule.source === 'manual'
                                                                                ? 'تحقق يدوي موثّق'
                                                                                : rule.check_mode === 'manual'
                                                                                  ? 'تحقق يدوي'
                                                                                  : 'فحص آلي'}
                                                                        </Badge>
                                                                        <Badge variant={statusMeta.badgeVariant}>
                                                                            {statusMeta.labelAr}
                                                                        </Badge>
                                                                    </div>
                                                                </div>

                                                                <p className="text-sm text-muted-foreground">
                                                                    {rule.description_ar}
                                                                </p>

                                                                {rule.detail && (
                                                                    <p className="text-xs text-foreground">
                                                                        <span className="font-semibold text-muted-foreground">
                                                                            الملاحظة المرصودة:{' '}
                                                                        </span>
                                                                        {rule.detail}
                                                                    </p>
                                                                )}

                                                                {rule.manual_note_ar && (
                                                                    <p className="text-xs text-foreground">
                                                                        <span className="font-semibold text-muted-foreground">
                                                                            ملاحظة التحقق اليدوي:{' '}
                                                                        </span>
                                                                        {rule.manual_note_ar}
                                                                    </p>
                                                                )}

                                                                {needsFix && (
                                                                    <Alert variant="info" role="note" className="mt-1 p-3 text-xs">
                                                                        <Wrench
                                                                            className="mt-0.5 size-3.5 shrink-0"
                                                                            aria-hidden="true"
                                                                        />
                                                                        <AlertDescription className="text-xs">
                                                                            <strong className="font-semibold">
                                                                                طريقة الإصلاح:{' '}
                                                                            </strong>
                                                                            <span>{rule.fix_hint_ar}</span>
                                                                        </AlertDescription>
                                                                    </Alert>
                                                                )}
                                                            </article>
                                                        );
                                                    })}
                                                </CardContent>
                                            </Card>
                                        );
                                    })}
                                </div>
                            )}
                        </section>
                    </SplitLayout>
                </PageBody>
            </div>
        </MainLayout>
    );
}
