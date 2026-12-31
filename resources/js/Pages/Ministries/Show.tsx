import { Link } from '@inertiajs/react';
import {
    ArrowLeft,
    Building2,
    Calendar,
    ChevronLeft,
    ExternalLink,
    FileText,
    Globe,
    GraduationCap,
    History,
    ShieldCheck,
} from 'lucide-react';
import MainLayout from '@/Layouts/MainLayout';
import { SectionHeading } from '@/Components/brand/SectionHeading';
import { PageBody, PageHeader } from '@/Components/layout';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import OfficialAvatar from '@/Domain/govtcvs/OfficialAvatar';
import { formatGovtDate, safeHref } from '@/Domain/govtcvs/constants';
import {
    MINISTRY_KIND_LABELS,
    MINISTRY_STATUS_LABELS,
    PROMISE_STATE_LABELS,
    RESTRUCTURING_KIND_LABELS,
    SUBORDINATE_BODY_KIND_LABELS,
    eraLabelById,
    type MinistryHierarchyTier,
    type MinistryShowProps,
} from '@/Domain/ministries/types';
import { formatTenureDurationAr } from './_lib/timelineModel';
import { MinistryLineageDiagram } from './_components/MinistryLineageDiagram';
import { GOVWEB_HEALTH_META } from '@/Domain/govweb/constants';
import type { GovWebHealthStatus } from '@/Domain/govweb/types';
import { socialPlatformLabel, socialVisual } from '@/Domain/syofficial/social';
import { SECTOR_LABELS } from '@/Domain/universities/helpers';
import { formatArabicCount } from '@/Lib/arabicCount';
import { cn } from '@/Lib/utils';

export default function MinistriesShow({
    meta,
    eras = [],
    ministry,
    hierarchy,
    official_accounts,
    gov_web,
    gov_apps = [],
    promises = [],
    sources = [],
    siblings = [],
    universities_summary = null,
}: MinistryShowProps) {
    const current = ministry.current_holder;
    const primaryAccount = official_accounts?.primary ?? null;
    const affiliatedAccounts = official_accounts?.affiliated ?? [];

    const fallbackTiers: MinistryHierarchyTier[] =
        !hierarchy && ministry.deputies.some((dep) => dep.is_current)
            ? [
                  {
                      tier: 'deputy_minister',
                      tier_label_ar: 'معاون وزير',
                      members: ministry.deputies
                          .filter((dep) => dep.is_current)
                          .map((dep) => ({
                              name_ar: dep.name,
                              role_title_ar: dep.title,
                              tier: 'deputy_minister',
                              tier_label_ar: 'معاون وزير',
                              is_acting: false,
                              started_at: dep.start_date,
                              first_seen_at: null,
                              last_seen_at: null,
                              mentions_count: 0,
                              decree: dep.decree,
                              source_url: dep.source_url,
                              govtcvs_slug: dep.govtcvs_slug,
                              govtcvs_url: dep.govtcvs_url,
                              portrait_url: dep.portrait_url,
                              institution_name_ar: null,
                          })),
                  },
              ]
            : [];

    const leadershipTiers = hierarchy ? hierarchy.leadership_tiers : fallbackTiers;
    const subordinateBodies = hierarchy?.subordinate_bodies ?? [];
    const leadershipCount =
        hierarchy?.stats.leadership_count ??
        leadershipTiers.reduce((acc, tier) => acc + tier.members.length, 0);
    const hasHierarchy = leadershipTiers.length > 0 || subordinateBodies.length > 0;

    const hasLineage =
        Boolean(ministry.lineage_summary_ar) ||
        ministry.predecessors.length > 0 ||
        ministry.successors.length > 0 ||
        (ministry.lineage_events?.length ?? 0) > 0;

    const primarySocialEntries = Object.entries(primaryAccount?.socials ?? {}).filter(
        ([, url]) => safeHref(url) !== null,
    );
    const officialWebsite = primaryAccount?.socials?.website
        ? safeHref(primaryAccount.socials.website)
        : null;

    return (
        <MainLayout>
            <div dir="rtl">
                <PageHeader
                    breadcrumbs={[
                        { label: 'وزارات سوريا', href: '/ministries' },
                        { label: ministry.name_ar },
                    ]}
                    title={ministry.name_ar}
                    subtitle={
                        ministry.name_en ? (
                            <span dir="ltr">{ministry.name_en}</span>
                        ) : undefined
                    }
                    meta={
                        <>
                            <Badge variant="secondary">
                                {MINISTRY_KIND_LABELS[ministry.kind]}
                            </Badge>
                            <Badge variant="outline">
                                {MINISTRY_STATUS_LABELS[ministry.status]}
                            </Badge>
                        </>
                    }
                    description={
                        ministry.lineage_summary_ar ?? ministry.entity_description_ar ?? undefined
                    }
                    divider
                />

                <PageBody className="space-y-8 pt-6">
                    {/* 1. Current Minister / Head Spotlight */}
                    {current && (
                        <section
                            aria-labelledby="current-holder-heading"
                            className="sz-ministries-stage rounded-2xl border border-border/80 bg-card p-5 text-card-foreground sm:p-6"
                        >
                            <h2
                                id="current-holder-heading"
                                className="mb-4 text-xs font-bold text-primary"
                            >
                                {ministry.kind === 'sovereign' ? 'المسؤول الحالي' : 'الوزير الحالي'}
                            </h2>

                            <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                                <div className="flex items-start gap-4">
                                    <OfficialAvatar
                                        name={current.name}
                                        resolvedPortraitUrl={current.portrait_url}
                                        size={84}
                                        priority
                                        className="ring-2 ring-primary/25"
                                    />
                                    <div className="space-y-1.5">
                                        <p className="font-display text-2xl font-extrabold text-foreground">
                                            {current.name}
                                        </p>
                                        <p className="text-sm font-semibold text-muted-foreground">
                                            {current.title}
                                        </p>
                                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                                            {current.start_date && (
                                                <span className="inline-flex items-center gap-1">
                                                    <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                                    <span>منذ</span>
                                                    <time
                                                        dateTime={current.start_date}
                                                        className="tabular-nums font-semibold text-foreground"
                                                    >
                                                        {formatGovtDate(current.start_date)}
                                                    </time>
                                                    {(() => {
                                                        const duration = formatTenureDurationAr(
                                                            current.start_date,
                                                        );
                                                        return duration ? (
                                                            <span className="tabular-nums">
                                                                · {duration}
                                                            </span>
                                                        ) : null;
                                                    })()}
                                                </span>
                                            )}
                                            {current.decree && (
                                                <Badge variant="outline" className="bg-background text-xs text-foreground">
                                                    {current.decree}
                                                </Badge>
                                            )}
                                        </div>
                                        {current.notes && (
                                            <p className="pt-1 text-xs leading-relaxed text-muted-foreground">
                                                {current.notes}
                                            </p>
                                        )}
                                    </div>
                                </div>

                                <div className="flex flex-wrap items-center gap-2 self-start sm:self-center">
                                    {current.govtcvs_url && (
                                        <Button asChild size="sm" className="min-h-10 gap-2 font-bold">
                                            <Link href={current.govtcvs_url}>
                                                <FileText className="h-4 w-4" aria-hidden="true" />
                                                <span>السيرة الذاتية الكاملة</span>
                                            </Link>
                                        </Button>
                                    )}
                                    {officialWebsite && (
                                        <Button asChild variant="outline" size="sm" className="min-h-10 gap-2 bg-background">
                                            <a
                                                href={officialWebsite}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                            >
                                                <Globe className="h-4 w-4" aria-hidden="true" />
                                                <span>الموقع الرسمي</span>
                                            </a>
                                        </Button>
                                    )}
                                </div>
                            </div>
                        </section>
                    )}

                    {/* Visual Institutional Lineage & Succession Track */}
                    <MinistryLineageDiagram ministry={ministry} />

                    {/* Leadership Hierarchy & Subordinate Bodies */}
                    {hasHierarchy && (
                        <section
                            aria-labelledby="hierarchy-heading"
                            className={cn('space-y-6', current && 'border-t border-border pt-6')}
                        >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <SectionHeading id="hierarchy-heading">الهيكل القيادي والمديريات التابعة</SectionHeading>
                                <div className="flex flex-wrap items-center gap-1.5">
                                    {leadershipCount > 0 && (
                                        <Badge variant="outline" className="tabular-nums text-xs">
                                            {formatArabicCount(leadershipCount, { one: 'قيادي واحد', two: 'قياديان', few: 'قياديين', many: 'قيادياً', hundred: 'قيادي' })}
                                        </Badge>
                                    )}
                                    {subordinateBodies.length > 0 && (
                                        <Badge variant="secondary" className="tabular-nums text-xs">
                                            {formatArabicCount(subordinateBodies.length, { one: 'جهة تابعة واحدة', two: 'جهتان تابعتان', few: 'جهات تابعة', many: 'جهة تابعة' })}
                                        </Badge>
                                    )}
                                </div>
                            </div>

                            {leadershipTiers.length > 0 && (
                                <div className="space-y-5">
                                    {leadershipTiers.map((tierGroup) => (
                                        <div key={tierGroup.tier} className="space-y-3">
                                            <div className="flex items-center gap-2">
                                                <h3 className="text-sm font-bold text-foreground">
                                                    {tierGroup.tier_label_ar}
                                                </h3>
                                                <Badge variant="outline" className="tabular-nums text-xs">
                                                    {tierGroup.members.length}
                                                </Badge>
                                            </div>

                                            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2" role="list">
                                                {tierGroup.members.map((member, index) => {
                                                    const memberSourceHref = member.source_url
                                                        ? safeHref(member.source_url)
                                                        : null;
                                                    const activityDate =
                                                        member.last_seen_at ?? member.first_seen_at;

                                                    return (
                                                        <li
                                                            key={`${tierGroup.tier}-${member.govtcvs_slug ?? member.name_ar}-${index}`}
                                                            className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-card p-4"
                                                        >
                                                            <div className="flex items-start gap-3">
                                                                <OfficialAvatar
                                                                    name={member.name_ar}
                                                                    resolvedPortraitUrl={member.portrait_url}
                                                                    size={52}
                                                                />
                                                                <div className="min-w-0 flex-1 space-y-1">
                                                                    <div className="flex flex-wrap items-center gap-1.5">
                                                                        <p className="text-sm font-bold text-foreground">
                                                                            {member.govtcvs_url ? (
                                                                                <Link
                                                                                    href={member.govtcvs_url}
                                                                                    className="hover:text-primary hover:underline"
                                                                                >
                                                                                    {member.name_ar}
                                                                                </Link>
                                                                            ) : (
                                                                                member.name_ar
                                                                            )}
                                                                        </p>
                                                                        {member.is_acting && (
                                                                            <Badge
                                                                                variant="secondary"
                                                                                className="text-xs"
                                                                            >
                                                                                بالتكليف
                                                                            </Badge>
                                                                        )}
                                                                    </div>

                                                                    <p className="text-xs font-medium text-muted-foreground">
                                                                        {member.role_title_ar}
                                                                    </p>

                                                                    {member.institution_name_ar &&
                                                                        member.institution_name_ar !==
                                                                            ministry.name_ar && (
                                                                            <p className="text-xs text-muted-foreground">
                                                                                {member.institution_name_ar}
                                                                            </p>
                                                                        )}

                                                                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 pt-0.5 text-xs text-muted-foreground">
                                                                        {member.started_at ? (
                                                                            <span className="inline-flex items-center gap-1">
                                                                                <Calendar
                                                                                    className="h-3.5 w-3.5 shrink-0"
                                                                                    aria-hidden="true"
                                                                                />
                                                                                <span>منذ</span>
                                                                                <time
                                                                                    dateTime={member.started_at}
                                                                                    className="tabular-nums font-medium text-foreground"
                                                                                >
                                                                                    {formatGovtDate(member.started_at)}
                                                                                </time>
                                                                            </span>
                                                                        ) : activityDate ? (
                                                                            <span className="inline-flex items-center gap-1">
                                                                                <Calendar
                                                                                    className="h-3.5 w-3.5 shrink-0"
                                                                                    aria-hidden="true"
                                                                                />
                                                                                <span>
                                                                                    {member.last_seen_at
                                                                                        ? 'آخر نشاط'
                                                                                        : 'رُصد منذ'}
                                                                                </span>
                                                                                <time
                                                                                    dateTime={activityDate}
                                                                                    className="tabular-nums font-medium text-foreground"
                                                                                >
                                                                                    {formatGovtDate(activityDate)}
                                                                                </time>
                                                                            </span>
                                                                        ) : null}

                                                                        {member.mentions_count > 0 && (
                                                                            <Badge
                                                                                variant="outline"
                                                                                className="tabular-nums text-xs"
                                                                            >
                                                                                مرات الرصد: {member.mentions_count}
                                                                            </Badge>
                                                                        )}

                                                                        {member.decree && (
                                                                            <Badge
                                                                                variant="outline"
                                                                                className="text-xs"
                                                                            >
                                                                                {member.decree}
                                                                            </Badge>
                                                                        )}
                                                                    </div>
                                                                </div>
                                                            </div>

                                                            {(member.govtcvs_url || memberSourceHref) && (
                                                                <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-2.5">
                                                                    {member.govtcvs_url && (
                                                                        <Link
                                                                            href={member.govtcvs_url}
                                                                            aria-label={`السيرة الذاتية — ${member.name_ar}`}
                                                                            className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-border px-2.5 py-1 text-xs font-semibold text-primary transition-colors hover:border-primary/40 hover:bg-primary/5"
                                                                        >
                                                                            <FileText
                                                                                className="h-3.5 w-3.5"
                                                                                aria-hidden="true"
                                                                            />
                                                                            <span>السيرة الذاتية</span>
                                                                        </Link>
                                                                    )}
                                                                    {memberSourceHref && (
                                                                        <a
                                                                            href={memberSourceHref}
                                                                            target="_blank"
                                                                            rel="noopener noreferrer"
                                                                            aria-label={`مصدر سجل ${member.name_ar}`}
                                                                            className="inline-flex min-h-9 items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
                                                                        >
                                                                            <span>المصدر</span>
                                                                            <ExternalLink
                                                                                className="h-3 w-3"
                                                                                aria-hidden="true"
                                                                            />
                                                                        </a>
                                                                    )}
                                                                </div>
                                                            )}
                                                        </li>
                                                    );
                                                })}
                                            </ul>
                                        </div>
                                    ))}
                                </div>
                            )}

                            {subordinateBodies.length > 0 && (
                                <div className="space-y-3">
                                    <h3 className="flex items-center gap-1.5 text-sm font-bold text-foreground">
                                        <Building2 className="h-4 w-4 text-primary" aria-hidden="true" />
                                        <span>المديريات والهيئات التابعة</span>
                                    </h3>

                                    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2" role="list">
                                        {subordinateBodies.map((body) => {
                                            const websiteHref = body.website
                                                ? safeHref(body.website)
                                                : null;
                                            const sourceHref = body.source_url
                                                ? safeHref(body.source_url)
                                                : null;
                                            const kindLabel =
                                                SUBORDINATE_BODY_KIND_LABELS[body.kind] ?? body.kind;

                                            return (
                                                <li
                                                    key={body.id}
                                                    className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-card p-4"
                                                >
                                                    <div className="space-y-2">
                                                        <div className="flex items-start justify-between gap-2">
                                                            <div className="min-w-0 space-y-0.5">
                                                                <p className="text-sm font-bold text-foreground">
                                                                    {body.name_ar}
                                                                </p>
                                                                {body.name_en && (
                                                                    <p className="text-xs text-muted-foreground">
                                                                        <span dir="ltr">{body.name_en}</span>
                                                                    </p>
                                                                )}
                                                            </div>
                                                            <Badge
                                                                variant="secondary"
                                                                className="shrink-0 text-xs"
                                                            >
                                                                {kindLabel}
                                                            </Badge>
                                                        </div>

                                                        {body.description_ar && (
                                                            <p className="text-xs leading-relaxed text-muted-foreground">
                                                                {body.description_ar}
                                                            </p>
                                                        )}

                                                        {body.head_name_ar && (
                                                            <div className="flex items-center gap-2.5 rounded-lg bg-muted/40 p-2.5">
                                                                <OfficialAvatar
                                                                    name={body.head_name_ar}
                                                                    resolvedPortraitUrl={
                                                                        body.head_portrait_url
                                                                    }
                                                                    size={36}
                                                                />
                                                                <div className="min-w-0">
                                                                    <p className="truncate text-xs font-bold text-foreground">
                                                                        {body.head_govtcvs_url ? (
                                                                            <Link
                                                                                href={body.head_govtcvs_url}
                                                                                className="hover:text-primary hover:underline"
                                                                            >
                                                                                {body.head_name_ar}
                                                                            </Link>
                                                                        ) : (
                                                                            body.head_name_ar
                                                                        )}
                                                                    </p>
                                                                    {body.head_title_ar && (
                                                                        <p className="truncate text-xs text-muted-foreground">
                                                                            {body.head_title_ar}
                                                                        </p>
                                                                    )}
                                                                </div>
                                                            </div>
                                                        )}
                                                    </div>

                                                    {(body.syofficial_url ||
                                                        websiteHref ||
                                                        sourceHref ||
                                                        body.last_seen_at) && (
                                                        <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-2.5 text-xs">
                                                            {body.syofficial_url && (
                                                                <Link
                                                                    href={body.syofficial_url}
                                                                    aria-label={`الحسابات الرسمية — ${body.name_ar}`}
                                                                    className="inline-flex min-h-9 items-center gap-1 rounded-md border border-border px-2.5 py-1 font-semibold text-primary transition-colors hover:border-primary/40 hover:bg-primary/5"
                                                                >
                                                                    <span>الحسابات الرسمية</span>
                                                                    <ChevronLeft
                                                                        className="h-3.5 w-3.5"
                                                                        aria-hidden="true"
                                                                    />
                                                                </Link>
                                                            )}
                                                            {websiteHref && (
                                                                <a
                                                                    href={websiteHref}
                                                                    target="_blank"
                                                                    rel="noopener noreferrer"
                                                                    aria-label={`الموقع الرسمي — ${body.name_ar}`}
                                                                    className="inline-flex min-h-9 items-center gap-1 rounded-md border border-border px-2.5 py-1 font-medium text-foreground transition-colors hover:border-primary/40 hover:text-primary"
                                                                >
                                                                    <Globe
                                                                        className="h-3.5 w-3.5"
                                                                        aria-hidden="true"
                                                                    />
                                                                    <span>الموقع الرسمي</span>
                                                                    <ExternalLink
                                                                        className="h-3 w-3"
                                                                        aria-hidden="true"
                                                                    />
                                                                </a>
                                                            )}
                                                            {sourceHref && (
                                                                <a
                                                                    href={sourceHref}
                                                                    target="_blank"
                                                                    rel="noopener noreferrer"
                                                                    aria-label={`مصدر — ${body.name_ar}`}
                                                                    className="inline-flex min-h-9 items-center gap-1 rounded-md border border-border px-2.5 py-1 font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
                                                                >
                                                                    <span>المصدر</span>
                                                                    <ExternalLink
                                                                        className="h-3 w-3"
                                                                        aria-hidden="true"
                                                                    />
                                                                </a>
                                                            )}
                                                            {body.last_seen_at && (
                                                                <span className="ms-auto text-muted-foreground">
                                                                    آخر رصد{' '}
                                                                    <time
                                                                        dateTime={body.last_seen_at}
                                                                        className="tabular-nums font-medium text-foreground"
                                                                    >
                                                                        {formatGovtDate(body.last_seen_at)}
                                                                    </time>
                                                                </span>
                                                            )}
                                                        </div>
                                                    )}
                                                </li>
                                            );
                                        })}
                                    </ul>
                                </div>
                            )}
                        </section>
                    )}

                    {/* 2. Timeline of Holders */}
                    <section
                        aria-labelledby="holders-timeline-heading"
                        className={cn(
                            'space-y-4',
                            (current || hasHierarchy) && 'border-t border-border pt-6',
                        )}
                    >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <SectionHeading id="holders-timeline-heading">التسلسل الزمني لشاغلي المنصب</SectionHeading>
                            {ministry.holders.length > 1 && (
                                <Badge variant="outline" className="tabular-nums">
                                    {formatArabicCount(ministry.holders.length, { one: 'سجل واحد', two: 'سجلان', few: 'سجلات', many: 'سجلاً', hundred: 'سجل' })}
                                </Badge>
                            )}
                        </div>

                        <ol className={cn('space-y-4', ministry.holders.length > 1 && 'ms-[3px] border-s-2 border-border ps-5')}>
                            {ministry.holders.map((holder) => (
                                <li
                                    key={`${holder.name}-${holder.start_date ?? ''}-${holder.title}`}
                                    className="relative rounded-xl border border-border bg-card p-4"
                                >
                                    {ministry.holders.length > 1 && (
                                        <span
                                            aria-hidden="true"
                                            className={cn(
                                                'absolute -start-7 top-5 h-3 w-3 rounded-full border-2 border-background',
                                                holder.is_current ? 'bg-primary' : 'bg-muted-foreground/60',
                                            )}
                                        />
                                    )}

                                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                                        <div className="flex items-start gap-3">
                                            <OfficialAvatar
                                                name={holder.name}
                                                resolvedPortraitUrl={holder.portrait_url}
                                                size={52}
                                            />
                                            <div className="space-y-1">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <h3 className="text-base font-bold text-foreground">
                                                        {holder.govtcvs_url ? (
                                                            <Link
                                                                href={holder.govtcvs_url}
                                                                className="hover:text-primary hover:underline"
                                                            >
                                                                {holder.name}
                                                            </Link>
                                                        ) : (
                                                            holder.name
                                                        )}
                                                    </h3>
                                                    {holder.is_current ? (
                                                        <Badge variant="default" className="text-xs">
                                                            حالي
                                                        </Badge>
                                                    ) : (
                                                        <Badge variant="secondary" className="text-xs">
                                                            سابق
                                                        </Badge>
                                                    )}
                                                    {holder.era && (
                                                        <Badge variant="outline" className="text-xs">
                                                            {eraLabelById(eras, holder.era)}
                                                        </Badge>
                                                    )}
                                                </div>

                                                <p className="text-sm font-medium text-muted-foreground">
                                                    {holder.title}
                                                </p>

                                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                                                    {holder.start_date && (
                                                        <span className="inline-flex items-center gap-1">
                                                            <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                                            <time
                                                                dateTime={holder.start_date}
                                                                className="tabular-nums font-medium text-foreground"
                                                            >
                                                                {formatGovtDate(holder.start_date)}
                                                            </time>
                                                            <span>←</span>
                                                            {holder.end_date ? (
                                                                <time
                                                                    dateTime={holder.end_date}
                                                                    className="tabular-nums font-medium text-foreground"
                                                                >
                                                                    {formatGovtDate(holder.end_date)}
                                                                </time>
                                                            ) : holder.is_current ? (
                                                                <span className="font-medium text-primary">
                                                                    حتى الآن
                                                                </span>
                                                            ) : (
                                                                <span>غير محدد</span>
                                                            )}
                                                        </span>
                                                    )}
                                                    {holder.decree && (
                                                        <span className="rounded-md bg-muted px-2 py-0.5 font-medium text-foreground">
                                                            {holder.decree}
                                                        </span>
                                                    )}
                                                </div>

                                                {holder.notes && (
                                                    <p className="pt-1 text-xs leading-relaxed text-muted-foreground">
                                                        {holder.notes}
                                                    </p>
                                                )}
                                            </div>
                                        </div>

                                        <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
                                            {holder.govtcvs_url && (
                                                <Button asChild variant="outline" size="sm" className="min-h-9 gap-1.5 text-xs">
                                                    <Link href={holder.govtcvs_url}>
                                                        <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                                                        <span>السيرة الذاتية</span>
                                                    </Link>
                                                </Button>
                                            )}
                                            <a
                                                href={holder.source_url}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex min-h-9 items-center gap-1 rounded-md border border-border px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
                                            >
                                                <span>المصدر</span>
                                                <ExternalLink className="h-3 w-3" aria-hidden="true" />
                                            </a>
                                        </div>
                                    </div>
                                </li>
                            ))}
                        </ol>
                    </section>

                    {/* 3. Merger / Split History */}
                    {hasLineage && (
                        <section
                            aria-labelledby="lineage-heading"
                            className="space-y-4 border-t border-border pt-6"
                        >
                            <SectionHeading id="lineage-heading">تاريخ الدمج والفصل الهيكلي</SectionHeading>

                            {ministry.lineage_summary_ar && (
                                <p className="rounded-xl bg-muted/40 p-4 text-sm leading-relaxed text-foreground">
                                    {ministry.lineage_summary_ar}
                                </p>
                            )}

                            {(ministry.predecessors.length > 0 || ministry.successors.length > 0) && (
                                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                    {ministry.predecessors.length > 0 && (
                                        <div className="space-y-2 rounded-xl border border-border bg-card p-4">
                                            <h3 className="text-xs font-bold text-muted-foreground">
                                                الوزارات والمناصب السابقة (سبقتها)
                                            </h3>
                                            <ul className="flex flex-wrap gap-2" role="list">
                                                {ministry.predecessors.map((pred) => (
                                                    <li key={pred.slug}>
                                                        <Link
                                                            href={`/ministries/${pred.slug}`}
                                                            className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-muted/50 px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-muted hover:text-primary"
                                                        >
                                                            <span>{pred.name_ar}</span>
                                                            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                                                        </Link>
                                                    </li>
                                                ))}
                                            </ul>
                                        </div>
                                    )}

                                    {ministry.successors.length > 0 && (
                                        <div className="space-y-2 rounded-xl border border-primary/25 bg-primary/5 p-4">
                                            <h3 className="text-xs font-bold text-primary">
                                                الوزارات والمناصب اللاحقة (خلفتها)
                                            </h3>
                                            <ul className="flex flex-wrap gap-2" role="list">
                                                {ministry.successors.map((succ) => (
                                                    <li key={succ.slug}>
                                                        <Link
                                                            href={`/ministries/${succ.slug}`}
                                                            className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-background/80 px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/10"
                                                        >
                                                            <span>{succ.name_ar}</span>
                                                            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                                                        </Link>
                                                    </li>
                                                ))}
                                            </ul>
                                        </div>
                                    )}
                                </div>
                            )}

                            {(ministry.lineage_events?.length ?? 0) > 0 && (
                                <ol className="space-y-3 border-s-2 border-primary/30 ps-4">
                                    {ministry.lineage_events!.map((ev, i) => (
                                        <li key={`${ev.date}-${i}`} className="rounded-xl border border-border bg-card p-3.5 text-sm">
                                            <div className="flex flex-wrap items-center justify-between gap-2">
                                                <div className="flex flex-wrap items-center gap-2">
                                                    <Badge variant="secondary" className="text-xs">
                                                        {RESTRUCTURING_KIND_LABELS[ev.kind] ?? ev.kind}
                                                    </Badge>
                                                    {ev.decree && (
                                                        <Badge variant="outline" className="text-xs">
                                                            {ev.decree}
                                                        </Badge>
                                                    )}
                                                </div>
                                                <time
                                                    dateTime={ev.date}
                                                    className="text-xs tabular-nums text-muted-foreground"
                                                >
                                                    {formatGovtDate(ev.date)}
                                                </time>
                                            </div>
                                            <p className="mt-2 text-sm text-foreground">{ev.label_ar}</p>
                                            <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
                                                {(ev.related_ministries ?? []).map((rel) => (
                                                    <Link
                                                        key={rel.slug}
                                                        href={`/ministries/${rel.slug}`}
                                                        className="font-semibold text-primary hover:underline"
                                                    >
                                                        {rel.name_ar}
                                                    </Link>
                                                ))}
                                                <a
                                                    href={ev.source_url}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="inline-flex items-center gap-1 text-muted-foreground hover:text-primary hover:underline"
                                                >
                                                    <span>المصدر</span>
                                                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                                                </a>
                                            </div>
                                        </li>
                                    ))}
                                </ol>
                            )}
                        </section>
                    )}

                    {/* 4. Official Accounts & Website */}
                    <section
                        aria-labelledby="official-accounts-heading"
                        className="space-y-5 border-t border-border pt-6"
                    >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <SectionHeading id="official-accounts-heading">الحسابات الرسمية والموقع الإلكتروني</SectionHeading>
                            <Link
                                href={primaryAccount?.syofficial_url ?? '/syofficial'}
                                className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                            >
                                <span>عرض في دليل الحسابات الرسمية</span>
                                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                            </Link>
                        </div>

                        {gov_web && (
                            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-4">
                                <div className="flex items-start gap-3">
                                    <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                                    <div className="space-y-1">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <p className="text-sm font-bold text-foreground">
                                                صحة الموقع الرسمي ومطابقته لمعايير الهيئة
                                            </p>
                                            <Badge variant="outline" className="text-xs">
                                                {GOVWEB_HEALTH_META[gov_web.health_status as GovWebHealthStatus]?.labelAr ?? gov_web.health_status}
                                            </Badge>
                                            {gov_web.score !== null && (
                                                <Badge variant="secondary" className="tabular-nums text-xs">
                                                    المطابقة {gov_web.score}%
                                                </Badge>
                                            )}
                                        </div>
                                        <p className="break-all text-xs text-muted-foreground">
                                            <span dir="ltr">{gov_web.url}</span>
                                        </p>
                                    </div>
                                </div>
                                <Link
                                    href={gov_web.gov_web_url}
                                    className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/15"
                                >
                                    <span>عرض تقرير المرصد</span>
                                    <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                                </Link>
                            </div>
                        )}

                        {primaryAccount && primarySocialEntries.length > 0 ? (
                            <div className="space-y-3">
                                <p className="text-sm font-semibold text-foreground">
                                    {primaryAccount.name_ar}
                                </p>
                                <ul className="flex flex-wrap gap-2.5" role="list">
                                    {primarySocialEntries.map(([platform, url]) => {
                                        const href = safeHref(url);
                                        if (!href) return null;
                                        const { Icon, iconClass, hoverClass } = socialVisual(platform);
                                        const label = socialPlatformLabel(platform, 'ar');
                                        return (
                                            <li key={platform}>
                                                <a
                                                    href={href}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className={cn(
                                                        'inline-flex min-h-10 items-center gap-2 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground transition-colors',
                                                        hoverClass,
                                                    )}
                                                >
                                                    <Icon className={cn('h-4 w-4 shrink-0', iconClass)} aria-hidden="true" />
                                                    <span>{label}</span>
                                                    <ExternalLink className="h-3 w-3 opacity-70" aria-hidden="true" />
                                                </a>
                                            </li>
                                        );
                                    })}
                                </ul>
                            </div>
                        ) : (
                            <p className="rounded-xl border border-dashed border-border bg-card/40 p-4 text-sm text-muted-foreground">
                                لم تُسجَّل حسابات رسمية مستقلة لهذه الجهة في{' '}
                                <Link href="/syofficial" className="font-semibold text-primary hover:underline">
                                    دليل الحسابات الرسمية
                                </Link>{' '}
                                حتى الآن.
                            </p>
                        )}

                        {affiliatedAccounts.length > 0 && (
                            <div className="space-y-3 pt-1">
                                <h3 className="flex items-center gap-1.5 text-sm font-bold text-foreground">
                                    <Building2 className="h-4 w-4 text-primary" aria-hidden="true" />
                                    <span>هيئات ومؤسسات تابعة ومرتبطة</span>
                                </h3>
                                <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2" role="list">
                                    {affiliatedAccounts.map((aff) => {
                                        const affSocials = Object.entries(aff.socials ?? {}).filter(
                                            ([, url]) => safeHref(url) !== null,
                                        );
                                        return (
                                            <li
                                                key={aff.id}
                                                className="space-y-2 rounded-xl border border-border bg-card p-4"
                                            >
                                                <p className="text-sm font-bold text-foreground">
                                                    {aff.name_ar}
                                                </p>
                                                {aff.description_ar && (
                                                    <p className="text-xs text-muted-foreground">
                                                        {aff.description_ar}
                                                    </p>
                                                )}
                                                <div className="flex flex-wrap gap-1.5">
                                                    {affSocials.map(([plat, url]) => {
                                                        const href = safeHref(url);
                                                        if (!href) return null;
                                                        const { Icon, iconClass } = socialVisual(plat);
                                                        const label = socialPlatformLabel(plat, 'ar');
                                                        return (
                                                            <a
                                                                key={plat}
                                                                href={href}
                                                                target="_blank"
                                                                rel="noopener noreferrer"
                                                                aria-label={`${label} — ${aff.name_ar}`}
                                                                className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-muted/50 px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:bg-muted hover:text-primary"
                                                            >
                                                                <Icon className={cn('h-3.5 w-3.5', iconClass)} aria-hidden="true" />
                                                                <span>{label}</span>
                                                            </a>
                                                        );
                                                    })}
                                                </div>
                                            </li>
                                        );
                                    })}
                                </ul>
                            </div>
                        )}
                    </section>

                    {/* 5. Related Gov Apps */}
                    {gov_apps.length > 0 && (
                        <section
                            aria-labelledby="gov-apps-heading"
                            className="space-y-4 border-t border-border pt-6"
                        >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <SectionHeading id="gov-apps-heading">التطبيقات والخدمات الإلكترونية التابعة</SectionHeading>
                                <Link
                                    href="/govapps"
                                    className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                                >
                                    <span>جميع التطبيقات الحكومية</span>
                                    <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                                </Link>
                            </div>

                            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2" role="list">
                                {gov_apps.map((app) => (
                                    <li key={app.id}>
                                        <Link
                                            href={app.url}
                                            className="flex h-full items-start gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:border-primary/40"
                                        >
                                            {app.icon && (
                                                <img
                                                    src={app.icon}
                                                    alt=""
                                                    loading="lazy"
                                                    decoding="async"
                                                    className="h-12 w-12 shrink-0 rounded-xl bg-muted object-cover"
                                                />
                                            )}
                                            <div className="min-w-0 space-y-1">
                                                <p className="text-sm font-bold text-foreground">
                                                    {app.name_ar}
                                                </p>
                                                {app.description_ar && (
                                                    <p className="line-clamp-2 text-xs text-muted-foreground">
                                                        {app.description_ar}
                                                    </p>
                                                )}
                                                <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary">
                                                    <span>{app.has_guide ? 'فتح دليل التطبيق' : 'عرض في دليل التطبيقات'}</span>
                                                    <ChevronLeft className="h-3 w-3" aria-hidden="true" />
                                                </span>
                                            </div>
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    )}

                    {/* 5b. Universities Directory (Ministry of Higher Education) */}
                    {universities_summary && universities_summary.universities_count > 0 && (
                        <section
                            aria-labelledby="ministry-universities-heading"
                            className="space-y-4 border-t border-border pt-6"
                        >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <SectionHeading id="ministry-universities-heading">
                                    الجامعات والمعاهد في دليل المساحة السورية
                                </SectionHeading>
                                <Link
                                    href="/universities"
                                    className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                                >
                                    <span>فتح خريطة ودليل الجامعات</span>
                                    <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                                </Link>
                            </div>

                            <div className="rounded-xl border border-border bg-card p-4 space-y-4">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <div className="flex items-center gap-2.5 text-sm text-muted-foreground">
                                        <GraduationCap className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
                                        <span>
                                            يضم الدليل{' '}
                                            <strong className="tabular-nums text-foreground">
                                                {universities_summary.universities_count}
                                            </strong>{' '}
                                            جامعة ومعهداً عبر{' '}
                                            <strong className="tabular-nums text-foreground">
                                                {universities_summary.campuses_count}
                                            </strong>{' '}
                                            حرماً جامعياً (حكومية، خاصة، معاهد عليا، والجامعة الافتراضية).
                                        </span>
                                    </div>
                                    <Button asChild size="sm" variant="outline">
                                        <Link href="/universities">استكشاف الخريطة والمقارنة</Link>
                                    </Button>
                                </div>

                                {universities_summary.featured.length > 0 && (
                                    <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3" role="list">
                                        {universities_summary.featured.map((uni) => (
                                            <li key={uni.slug}>
                                                <Link
                                                    href={uni.url}
                                                    className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-muted/25 px-3 py-2 text-xs transition-colors hover:border-primary/40 hover:text-primary"
                                                >
                                                    <span className="truncate font-semibold text-foreground">{uni.name_ar}</span>
                                                    <Badge variant="outline" className="shrink-0 text-[10px]">
                                                        {SECTOR_LABELS[uni.sector]}
                                                    </Badge>
                                                </Link>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </div>
                        </section>
                    )}

                    {/* 6. Related Promises */}
                    {promises.length > 0 && (
                        <section
                            aria-labelledby="promises-heading"
                            className="space-y-4 border-t border-border pt-6"
                        >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <SectionHeading id="promises-heading">وعود مسجّلة في عداد الوعود</SectionHeading>
                                <Link
                                    href="/promises"
                                    className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                                >
                                    <span>عداد الوعود</span>
                                    <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                                </Link>
                            </div>

                            <ol className="divide-y divide-border rounded-xl border border-border bg-card px-4 sm:px-5">
                                {promises.map((promise) => (
                                    <li key={promise.number} className="py-3.5">
                                        <div className="flex flex-wrap items-start justify-between gap-2">
                                            <div className="space-y-1">
                                                <Link
                                                    href={promise.url}
                                                    className="text-sm font-bold text-foreground hover:text-primary hover:underline"
                                                >
                                                    <span
                                                        dir="ltr"
                                                        className="me-1.5 text-xs tabular-nums text-muted-foreground"
                                                    >
                                                        #{promise.number}
                                                    </span>
                                                    {promise.title}
                                                </Link>
                                                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground">
                                                    <span>المتحدث: {promise.speaker_name}</span>
                                                    {promise.statement_date && (
                                                        <time
                                                            dateTime={promise.statement_date}
                                                            className="tabular-nums"
                                                        >
                                                            {formatGovtDate(promise.statement_date)}
                                                        </time>
                                                    )}
                                                </div>
                                            </div>
                                            <Badge variant="outline" className="shrink-0 text-xs">
                                                {PROMISE_STATE_LABELS[promise.display_state] ??
                                                    PROMISE_STATE_LABELS[promise.status] ??
                                                    promise.display_state}
                                            </Badge>
                                        </div>
                                    </li>
                                ))}
                            </ol>
                        </section>
                    )}

                    {/* 7. Sources */}
                    <section
                        aria-labelledby="sources-heading"
                        className="space-y-3 border-t border-border pt-6"
                    >
                        <SectionHeading id="sources-heading">المصادر والتوثيق</SectionHeading>

                        <ul className="space-y-2 text-sm" role="list">
                            {sources.map((src) => (
                                <li key={src.url}>
                                    <a
                                        href={src.url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline"
                                    >
                                        <span>{src.label_ar}</span>
                                        <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                    </a>
                                </li>
                            ))}
                        </ul>
                        {meta.updated_at && (
                            <p className="text-xs text-muted-foreground">
                                آخر تحديث مرجعي:{' '}
                                <time dateTime={meta.updated_at} className="tabular-nums font-medium text-foreground">
                                    {formatGovtDate(meta.updated_at)}
                                </time>
                            </p>
                        )}
                    </section>

                    {/* Other Ministries Navigation */}
                    {siblings.length > 0 && (
                        <section
                            aria-labelledby="other-ministries-heading"
                            className="space-y-3 border-t border-border pt-6"
                        >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <SectionHeading id="other-ministries-heading">
                                    {ministry.kind === 'sovereign'
                                        ? 'هيئات سيادية أخرى'
                                        : 'وزارات سورية أخرى'}
                                </SectionHeading>
                                <Link
                                    href="/ministries"
                                    className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                                >
                                    <span>العودة إلى دليل الوزارات</span>
                                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                                </Link>
                            </div>
                            <ul className="flex flex-wrap gap-2" role="list">
                                {siblings.map((sib) => (
                                    <li key={sib.slug}>
                                        <Link
                                            href={`/ministries/${sib.slug}`}
                                            className="inline-flex min-h-9 items-center rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-primary/40 hover:text-primary"
                                        >
                                            {sib.name_ar}
                                        </Link>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    )}
                </PageBody>
            </div>
        </MainLayout>
    );
}
