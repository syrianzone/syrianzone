import { useMemo, useState } from 'react';
import { Link } from '@inertiajs/react';
import { ExternalLink, MapPin, Plus, Search, Sprout, TreePine } from 'lucide-react';
import MainLayout from '@/Layouts/MainLayout';
import { PageBody, PageHeader } from '@/Components/layout';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import { FilterChip } from '@/Components/ui/filter-chip';
import { Input } from '@/Components/ui/input';
import { normalizeArabic } from '@/Lib/arabic';
import {
    CAMPAIGN_STATUS_LABELS,
    campaignSuggestionUrl,
    formatReviewDate,
    formatSeedlingsCount,
    type CampaignStatus,
    type GharsCampaign,
    type GharsCampaignsProps,
} from '@/Domain/ghars/ghars';

function StatusBadge({ status }: { status: CampaignStatus }) {
    const variant = status === 'active' ? 'default' : status === 'ongoing' ? 'secondary' : 'outline';
    return (
        <Badge variant={variant} className="whitespace-nowrap">
            {CAMPAIGN_STATUS_LABELS[status]}
        </Badge>
    );
}

function CampaignCard({ campaign: c }: { campaign: GharsCampaign }) {
    const progressPct =
        c.plantedCount && c.seedlingsCount > 0
            ? Math.min(100, Math.round((c.plantedCount / c.seedlingsCount) * 100))
            : null;

    return (
        <li className="flex flex-col justify-between gap-4 rounded-2xl border border-border/70 bg-card p-5 transition-colors hover:border-foreground/25">
            <div className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                        <StatusBadge status={c.status} />
                        {c.governorateId === 'syria' ? (
                            <Badge variant="outline" className="gap-1 whitespace-nowrap">
                                <MapPin className="h-3 w-3" aria-hidden="true" />
                                {c.governorateLabel}
                            </Badge>
                        ) : (
                            <Link
                                href={`/governorates/${c.governorateId}`}
                                className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-muted/40 px-2.5 py-0.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                            >
                                <MapPin className="h-3 w-3 text-primary" aria-hidden="true" />
                                {c.governorateLabel}
                            </Link>
                        )}
                    </div>
                    <span className="text-xs text-muted-foreground">{c.organizer}</span>
                </div>

                <h2 className="text-base font-bold leading-snug text-foreground">{c.title}</h2>

                <div className="rounded-xl bg-muted/40 px-3.5 py-2.5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                        <span className="text-2xl font-extrabold tabular-nums text-foreground" dir="ltr">
                            {formatSeedlingsCount(c.seedlingsCount, c.seedlingsApproximate)}
                        </span>
                        <span className="text-xs font-medium text-muted-foreground">{c.metricLabel}</span>
                    </div>
                    {progressPct !== null && c.plantedNoteAr && (
                        <div className="mt-2.5 space-y-1.5">
                            <div
                                className="h-1.5 w-full overflow-hidden rounded-full bg-background"
                                role="progressbar"
                                aria-valuenow={progressPct}
                                aria-valuemin={0}
                                aria-valuemax={100}
                                aria-label={`التقدّم المعلن في ${c.title}`}
                            >
                                <div className="h-full rounded-full bg-primary" style={{ width: `${progressPct}%` }} />
                            </div>
                            <p className="text-xs text-muted-foreground">{c.plantedNoteAr}</p>
                        </div>
                    )}
                </div>

                <p className="text-sm leading-relaxed text-muted-foreground">{c.summaryAr}</p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border/50 pt-3">
                <Button variant="outline" size="sm" asChild className="gap-1.5">
                    <a href={c.followUrl} target="_blank" rel="noopener noreferrer">
                        {c.followLabel}
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        <span className="sr-only">(يفتح في نافذة جديدة)</span>
                    </a>
                </Button>
                <a
                    href={c.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs text-muted-foreground underline decoration-dotted underline-offset-4 hover:text-primary"
                >
                    المصدر الموثّق
                    <span className="sr-only"> ({c.sourceTitle}، يفتح في نافذة جديدة)</span>
                </a>
            </div>
        </li>
    );
}

export default function GharsCampaigns({ campaigns, stats, lastReviewed }: GharsCampaignsProps) {
    const [govFilter, setGovFilter] = useState<string>('all');
    const [query, setQuery] = useState('');

    const govOptions = useMemo(() => {
        const seen = new Map<string, string>();
        for (const c of campaigns) {
            if (!seen.has(c.governorateId)) {
                seen.set(c.governorateId, c.governorateLabel);
            }
        }
        return Array.from(seen.entries()).map(([id, label]) => ({ id, label }));
    }, [campaigns]);

    const visible = useMemo(() => {
        const q = normalizeArabic(query);
        return campaigns.filter((c) => {
            if (govFilter !== 'all' && c.governorateId !== govFilter) return false;
            if (!q) return true;
            return normalizeArabic(`${c.title} ${c.governorateLabel} ${c.organizer} ${c.summaryAr}`).includes(q);
        });
    }, [campaigns, govFilter, query]);

    return (
        <MainLayout>
            <div dir="rtl">
                <PageHeader
                    breadcrumbs={[
                        { label: 'غرس', href: '/ghars' },
                        { label: 'الحملات الوطنية' },
                    ]}
                    title="الحملات الوطنية للتشجير والغرس"
                    subtitle="رصد موثّق لحملات التشجير والمبادرات الزراعية في سوريا"
                    description="صفحة تجمع أبرز حملات التشجير والغرس الوطنية والمحلية في المحافظات السورية، مع أعداد الغراس المستهدفة والمزروعة، وروابط المتابعة الرسمية والإخبارية الموثّقة."
                    actions={
                        <Button variant="outline" size="sm" asChild className="gap-1.5">
                            <a href={campaignSuggestionUrl()} target="_blank" rel="noopener noreferrer">
                                <Plus className="h-4 w-4" aria-hidden="true" />
                                أضف أو حدّث حملة
                                <span className="sr-only">(يفتح في نافذة جديدة)</span>
                            </a>
                        </Button>
                    }
                    divider
                />

                <PageBody className="space-y-6 pt-6">
                    <section aria-label="إحصائيات حملات التشجير" className="rounded-2xl border border-border/70 bg-card p-5">
                        <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
                            <div>
                                <dt className="text-muted-foreground">الحملات المرصودة</dt>
                                <dd className="mt-1 text-2xl font-bold tabular-nums text-foreground">{stats.total}</dd>
                            </div>
                            <div>
                                <dt className="text-muted-foreground">نشطة ومستمرة</dt>
                                <dd className="mt-1 text-2xl font-bold tabular-nums text-foreground">{stats.active}</dd>
                            </div>
                            <div>
                                <dt className="text-muted-foreground">إجمالي الغراس المعلنة</dt>
                                <dd className="mt-1 text-2xl font-bold tabular-nums text-foreground">
                                    <span dir="ltr" className="inline-block">
                                        +{stats.totalSeedlings.toLocaleString('en-US')}
                                    </span>
                                </dd>
                            </div>
                            <div>
                                <dt className="text-muted-foreground">محافظات مغطّاة</dt>
                                <dd className="mt-1 text-2xl font-bold tabular-nums text-foreground">
                                    {stats.governorates}
                                </dd>
                            </div>
                        </dl>
                    </section>

                    <div className="flex flex-col gap-3 rounded-xl border border-input bg-card p-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex flex-wrap gap-1.5" role="group" aria-label="تصفية حسب المحافظة">
                            <FilterChip active={govFilter === 'all'} onClick={() => setGovFilter('all')}>
                                الكل
                            </FilterChip>
                            {govOptions.map((g) => (
                                <FilterChip
                                    key={g.id}
                                    active={govFilter === g.id}
                                    onClick={() => setGovFilter(g.id)}
                                >
                                    {g.label}
                                </FilterChip>
                            ))}
                        </div>
                        <div className="relative w-full sm:max-w-xs">
                            <Search
                                className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                                aria-hidden="true"
                            />
                            <Input
                                type="search"
                                value={query}
                                onChange={(e) => setQuery(e.target.value)}
                                placeholder="ابحث باسم الحملة أو المحافظة..."
                                aria-label="ابحث في الحملات الوطنية"
                                className="ps-9"
                            />
                        </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                        <span role="status" aria-live="polite">
                            {visible.length === campaigns.length
                                ? `عدد الحملات: ${campaigns.length}`
                                : `الحملات المعروضة: ${visible.length} من ${campaigns.length}`}
                        </span>
                        {lastReviewed && (
                            <span>
                                آخر مراجعة:{' '}
                                <time dateTime={lastReviewed}>{formatReviewDate(lastReviewed)}</time>
                            </span>
                        )}
                    </div>

                    {visible.length === 0 ? (
                        <div className="rounded-2xl border border-dashed border-border py-14 text-center text-sm text-muted-foreground">
                            <p>لا توجد حملة تطابق هذا البحث.</p>
                            <Button
                                variant="outline"
                                size="sm"
                                className="mt-4"
                                onClick={() => {
                                    setGovFilter('all');
                                    setQuery('');
                                }}
                            >
                                عرض جميع الحملات
                            </Button>
                        </div>
                    ) : (
                        <ul className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
                            {visible.map((c) => (
                                <CampaignCard key={c.slug} campaign={c} />
                            ))}
                            <li className="group relative flex min-h-[14rem] flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-border bg-muted/20 p-6 text-center transition-colors hover:border-primary/50 hover:bg-primary/5 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-background">
                                <span
                                    aria-hidden="true"
                                    className="flex h-11 w-11 items-center justify-center rounded-full border border-dashed border-primary/40 bg-background text-primary"
                                >
                                    <TreePine className="h-5 w-5" />
                                </span>
                                <div className="space-y-1">
                                    <h2 className="text-base font-bold text-foreground">
                                        <a
                                            href={campaignSuggestionUrl()}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none"
                                        >
                                            اقترح إضافة حملة تشجير
                                            <span className="sr-only"> (يفتح في نافذة جديدة)</span>
                                        </a>
                                    </h2>
                                    <p className="text-xs leading-relaxed text-muted-foreground">
                                        هل تعرف مبادرة تشجير محلية أو رقماً محدّثاً لحملة قائمة؟ أرسل التفاصيل مع
                                        المصدر لنضيفها هنا.
                                    </p>
                                </div>
                                <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary">
                                    إرسال مبادرة
                                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                                </span>
                            </li>
                        </ul>
                    )}

                    <section className="flex flex-col items-start justify-between gap-4 rounded-2xl border border-primary/25 bg-primary/5 p-5 sm:flex-row sm:items-center">
                        <div className="space-y-1">
                            <h2 className="flex items-center gap-2 text-base font-bold text-foreground">
                                <Sprout className="h-5 w-5 text-primary" aria-hidden="true" />
                                تزرع في بيتك أيضاً؟
                            </h2>
                            <p className="text-sm text-muted-foreground">
                                تصفّح دليل النباتات المنزلية السورية أو جرّب محرك الزراعة المنزلية لتعرف الأنسب لمحافظتك.
                            </p>
                        </div>
                        <div className="flex flex-wrap gap-2">
                            <Button variant="outline" size="sm" asChild>
                                <Link href="/ghars">دليل غرس</Link>
                            </Button>
                            <Button size="sm" asChild>
                                <Link href="/ghars/advisor">محرك الزراعة المنزلية</Link>
                            </Button>
                        </div>
                    </section>
                </PageBody>
            </div>
        </MainLayout>
    );
}
