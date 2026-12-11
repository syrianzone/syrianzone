import React, { useMemo } from 'react';
import { Head, Link } from '@inertiajs/react';
import {
    AlertTriangle,
    Building2,
    CheckCircle2,
    Clock,
    ExternalLink,
    Globe,
    History,
    Lock,
    ShieldAlert,
    Smartphone,
    Wrench,
} from 'lucide-react';
import MainLayout from '@/Layouts/MainLayout';
import { CardGrid, EmptyState, PageBody, PageHeader } from '@/Components/layout';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/Components/ui/card';
import {
    formatResponseMs,
    GOVWEB_AXIS_META,
    GOVWEB_CATEGORY_LABELS,
    GOVWEB_HEALTH_META,
    GOVWEB_RULE_STATUS_META,
    scoreBadgeVariant,
    scoreBarClass,
    scoreToneClass,
} from '@/Domain/govweb/constants';
import type { GovWebRuleBreakdownItem, GovWebShowPayload } from '@/Domain/govweb/types';
import { formatGregorianSyrianShort, formatSyrianDateTime } from '@/Lib/syrian-date';
import { cn } from '@/Lib/utils';

const VANTAGE_LABELS: Record<string, string> = {
    external: 'خارجي',
    syria: 'من داخل سوريا',
    combined: 'مدمج',
};

export default function GovWebShow({
    guide,
    axes,
    site,
    latest_audit,
    rule_breakdown,
    history,
    related_links,
}: GovWebShowPayload) {
    const healthMeta = GOVWEB_HEALTH_META[site.latest_health_status];

    const groupedRules = useMemo(() => {
        return axes.map((axis) => ({
            axis,
            items: rule_breakdown.filter((item) => item.axis === axis.key),
        }));
    }, [axes, rule_breakdown]);

    const failingCount = useMemo(
        () => rule_breakdown.filter((r) => r.status === 'fail').length,
        [rule_breakdown],
    );
    const warningCount = useMemo(
        () => rule_breakdown.filter((r) => r.status === 'warn').length,
        [rule_breakdown],
    );
    const passingCount = useMemo(
        () => rule_breakdown.filter((r) => r.status === 'pass').length,
        [rule_breakdown],
    );

    return (
        <MainLayout>
            <Head title={`${site.name_ar} — مرصد المواقع الحكومية`} />
            <div dir="rtl">
                <PageHeader
                    breadcrumbs={[
                        { label: 'الرئيسية', href: '/' },
                        { label: 'مرصد المواقع الحكومية', href: '/gov-web' },
                        { label: site.name_ar },
                    ]}
                    title={site.name_ar}
                    subtitle={site.name_en ?? undefined}
                    meta={
                        <>
                            <Badge variant={healthMeta.badgeVariant}>{healthMeta.labelAr}</Badge>
                            <Badge variant="outline">{GOVWEB_CATEGORY_LABELS[site.category]}</Badge>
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
                                    <Link href={related_links.ministry_url}>
                                        <Building2 className="size-3.5" aria-hidden="true" />
                                        <span>صفحة الوزارة</span>
                                    </Link>
                                </Button>
                            )}
                            {related_links.syofficial_url && (
                                <Button asChild variant="outline" size="sm" className="gap-1.5">
                                    <Link href={related_links.syofficial_url}>
                                        <Globe className="size-3.5" aria-hidden="true" />
                                        <span>الحسابات الرسمية</span>
                                    </Link>
                                </Button>
                            )}
                            {related_links.gov_app_url && (
                                <Button asChild variant="outline" size="sm" className="gap-1.5">
                                    <Link href={related_links.gov_app_url}>
                                        <Smartphone className="size-3.5" aria-hidden="true" />
                                        <span>التطبيق الحكومي</span>
                                    </Link>
                                </Button>
                            )}
                        </div>
                    }
                    divider
                />

                <PageBody className="grid gap-8 pt-6">
                    {/* Score & Technical Snapshot Hero Card */}
                    <section aria-labelledby="site-score-summary">
                        <h2 id="site-score-summary" className="sr-only">
                            ملخص درجة الامتثال والحالة التقنية
                        </h2>
                        <Card>
                            <CardContent className="grid gap-6 p-6 lg:grid-cols-[16rem_minmax(0,1fr)]">
                                <div className="flex flex-col justify-between rounded-lg border border-border bg-muted/35 p-5">
                                    <div>
                                        <span className="text-xs font-medium text-muted-foreground">
                                            النتيجة الإجمالية للامتثال
                                        </span>
                                        <div
                                            className={cn(
                                                'mt-2 font-display text-5xl font-extrabold leading-none',
                                                scoreToneClass(site.latest_score),
                                            )}
                                        >
                                            {site.latest_score !== null ? `${site.latest_score}` : '—'}
                                            {site.latest_score !== null && (
                                                <span className="ms-1 text-lg font-normal text-muted-foreground">
                                                    /100
                                                </span>
                                            )}
                                        </div>
                                        {site.latest_automated_score !== null && (
                                            <p className="mt-2 text-xs text-muted-foreground">
                                                الفحص الآلي فقط:{' '}
                                                <strong className="text-foreground">
                                                    {site.latest_automated_score}/100
                                                </strong>
                                            </p>
                                        )}
                                    </div>
                                    <div className="mt-4 flex flex-wrap gap-1.5 text-xs">
                                        <Badge variant="success">{passingCount} مطابق</Badge>
                                        <Badge variant="warning">{warningCount} تنبيه</Badge>
                                        <Badge variant="destructive">{failingCount} غير مطابق</Badge>
                                    </div>
                                </div>

                                <div className="grid gap-4">
                                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                                        <div className="rounded-lg border border-border bg-card p-3.5">
                                            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                                <Globe className="size-3.5" aria-hidden="true" />
                                                <span>رمز HTTP</span>
                                            </div>
                                            <div dir="ltr" className="mt-1 font-mono text-lg font-bold text-foreground">
                                                {site.latest_http_status ?? '—'}
                                            </div>
                                        </div>

                                        <div className="rounded-lg border border-border bg-card p-3.5">
                                            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                                <Clock className="size-3.5" aria-hidden="true" />
                                                <span>زمن الاستجابة</span>
                                            </div>
                                            <div className="mt-1 font-display text-lg font-bold text-foreground">
                                                {formatResponseMs(site.latest_response_time_ms)}
                                            </div>
                                        </div>

                                        <div className="rounded-lg border border-border bg-card p-3.5">
                                            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                                <Lock className="size-3.5" aria-hidden="true" />
                                                <span>شهادة TLS</span>
                                            </div>
                                            <div className="mt-1 text-sm font-bold text-foreground">
                                                {latest_audit?.tls_valid === true ? (
                                                    <span className="text-success">صالحة</span>
                                                ) : latest_audit?.tls_valid === false ? (
                                                    <span className="text-destructive">غير صالحة</span>
                                                ) : (
                                                    <span className="text-muted-foreground">—</span>
                                                )}
                                                {latest_audit?.tls_expires_at && (
                                                    <span className="block text-xs font-normal text-muted-foreground">
                                                        تنتهي {formatGregorianSyrianShort(latest_audit.tls_expires_at)}
                                                    </span>
                                                )}
                                            </div>
                                        </div>

                                        <div className="rounded-lg border border-border bg-card p-3.5">
                                            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                                <ShieldAlert className="size-3.5" aria-hidden="true" />
                                                <span>مخالفات axe-core</span>
                                            </div>
                                            <div className="mt-1 font-display text-lg font-bold text-foreground">
                                                {latest_audit?.axe_violations_count !== null &&
                                                latest_audit?.axe_violations_count !== undefined
                                                    ? String(latest_audit.axe_violations_count)
                                                    : '—'}
                                            </div>
                                        </div>
                                    </div>

                                    {latest_audit && (
                                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/35 px-4 py-2.5 text-xs text-muted-foreground">
                                            <span>
                                                آخر فحص:{' '}
                                                <time
                                                    dateTime={latest_audit.checked_at}
                                                    className="font-medium text-foreground"
                                                >
                                                    {formatSyrianDateTime(latest_audit.checked_at)}
                                                </time>
                                                {' · '}
                                                الشهر: <span dir="ltr">{latest_audit.run_month}</span>
                                                {' · '}
                                                نقطة الرصد:{' '}
                                                {VANTAGE_LABELS[latest_audit.vantage] ?? latest_audit.vantage}
                                            </span>
                                            {latest_audit.final_url && latest_audit.final_url !== site.url && (
                                                <span dir="ltr" className="truncate font-mono">
                                                    Final: {latest_audit.final_url}
                                                </span>
                                            )}
                                        </div>
                                    )}

                                    {(latest_audit?.notes_ar || site.notes_ar) && (
                                        <p className="rounded-lg border border-border bg-card px-4 py-3 text-sm text-foreground">
                                            {latest_audit?.notes_ar ?? site.notes_ar}
                                        </p>
                                    )}

                                    {latest_audit && latest_audit.soft_404_flags.length > 0 && (
                                        <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/35 px-4 py-2.5 text-xs">
                                            <AlertTriangle
                                                className="size-4 shrink-0 text-warning"
                                                aria-hidden="true"
                                            />
                                            <span className="font-semibold text-foreground">ملاحظات المحتوى والاتصال:</span>
                                            {latest_audit.soft_404_flags.map((flag) => (
                                                <Badge key={flag} variant="warning" dir="ltr" className="font-mono">
                                                    {flag}
                                                </Badge>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            </CardContent>
                        </Card>
                    </section>

                    {/* 4-Axis Breakdown */}
                    <section aria-labelledby="axis-breakdown-heading" className="grid gap-3.5">
                        <h2 id="axis-breakdown-heading" className="font-display text-xl font-extrabold text-foreground">
                            درجات المحاور الأربعة
                        </h2>
                        <CardGrid columns={4}>
                            {axes.map((axis) => {
                                const score = latest_audit?.axis_scores[axis.key] ?? null;
                                return (
                                    <Card key={axis.key}>
                                        <CardHeader className="pb-2">
                                            <CardDescription>{axis.label_ar}</CardDescription>
                                            <CardTitle className={cn('font-display text-3xl', scoreToneClass(score))}>
                                                {score !== null ? `${score}%` : '—'}
                                            </CardTitle>
                                        </CardHeader>
                                        <CardContent className="grid gap-2">
                                            <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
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

                    {/* Monthly History Timeline */}
                    {history.length > 0 && (
                        <section aria-labelledby="history-heading" className="grid gap-3.5">
                            <div className="flex items-center gap-2">
                                <History className="size-5 text-primary" aria-hidden="true" />
                                <h2 id="history-heading" className="font-display text-xl font-extrabold text-foreground">
                                    السجل الشهري للفحوصات ({history.length})
                                </h2>
                            </div>
                            <Card>
                                <CardContent className="divide-y divide-border p-0">
                                    {history.map((entry) => {
                                        const meta = GOVWEB_HEALTH_META[entry.health_status];
                                        return (
                                            <div
                                                key={entry.id}
                                                className="grid gap-3 px-5 py-3.5 sm:grid-cols-[7rem_auto_minmax(0,1fr)_auto] sm:items-center"
                                            >
                                                <div dir="ltr" className="font-mono text-sm font-semibold text-foreground">
                                                    {entry.run_month}
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <Badge variant={meta.badgeVariant}>{meta.labelAr}</Badge>
                                                    {entry.http_status !== null && (
                                                        <span dir="ltr" className="font-mono text-xs text-muted-foreground">
                                                            HTTP {entry.http_status}
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="flex items-center gap-2">
                                                    <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                                                        <div
                                                            className={cn(
                                                                'h-full rounded-full',
                                                                scoreBarClass(entry.overall_score),
                                                            )}
                                                            style={{ width: `${entry.overall_score}%` }}
                                                        />
                                                    </div>
                                                    <span
                                                        className={cn(
                                                            'w-12 text-end font-display text-sm font-bold',
                                                            scoreToneClass(entry.overall_score),
                                                        )}
                                                    >
                                                        {entry.overall_score}%
                                                    </span>
                                                </div>
                                                <div className="text-xs text-muted-foreground">
                                                    {formatResponseMs(entry.response_time_ms)}
                                                </div>
                                            </div>
                                        );
                                    })}
                                </CardContent>
                            </Card>
                        </section>
                    )}

                    {/* Actionable Developer Compliance & Remediation Report */}
                    <section aria-labelledby="remediation-heading" className="grid gap-4">
                        <div className="flex flex-wrap items-end justify-between gap-2">
                            <div>
                                <h2
                                    id="remediation-heading"
                                    className="font-display text-2xl font-extrabold text-foreground"
                                >
                                    تقرير المطابقة والإصلاح للمطورين
                                </h2>
                                <p className="mt-1 text-sm text-muted-foreground">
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
                                </p>
                            </div>
                        </div>

                        {rule_breakdown.length === 0 ? (
                            <EmptyState
                                icon={<CheckCircle2 className="size-10" aria-hidden="true" />}
                                title="لم يُسجّل فحص لهذا الموقع بعد"
                                description="سيظهر تقرير المطابقة التفصيلي فور تنفيذ أول دورة فحص شهرية."
                            />
                        ) : (
                            <div className="grid gap-5">
                                {groupedRules.map(({ axis, items }) => {
                                    const axisScore = latest_audit?.axis_scores[axis.key] ?? null;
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
                                                    <Badge variant={scoreBadgeVariant(axisScore)}>
                                                        {axisScore !== null ? `${axisScore}/100` : 'غير مقيّم'}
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
                                                                <div className="mt-1 flex items-start gap-2 rounded-md border border-border bg-muted/35 p-3 text-xs text-foreground">
                                                                    <Wrench
                                                                        className="mt-0.5 size-3.5 shrink-0 text-primary"
                                                                        aria-hidden="true"
                                                                    />
                                                                    <div>
                                                                        <strong className="font-semibold">
                                                                            طريقة الإصلاح:{' '}
                                                                        </strong>
                                                                        <span>{rule.fix_hint_ar}</span>
                                                                    </div>
                                                                </div>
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
                </PageBody>
            </div>
        </MainLayout>
    );
}
