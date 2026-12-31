import React, { useState } from 'react';
import { CheckCircle2, ExternalLink, RefreshCw, Search } from 'lucide-react';
import AdminLayout from '@/Components/admin/AdminLayout';
import DirectoryEmptyState from '@/Components/directory/DirectoryEmptyState';
import { ResponsiveTable } from '@/Components/directory/ResponsiveTable';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/Components/ui/card';
import { Input } from '@/Components/ui/input';
import { Label } from '@/Components/ui/label';
import { TableCell, TableHead, TableRow } from '@/Components/ui/table';
import {
    directoryParityAdminApi,
    type DirectoryHostLookupResult,
    type DirectoryParityAuditResult,
} from '@/Domain/civicAdmin/api';
import { apiErrorMessage } from '@/Lib/api';
import { notify } from '@/Lib/notify';
import { useTabList } from '@/Lib/useTabList';
import { cn } from '@/Lib/utils';

interface DirectoriesAdminIndexProps {
    initialAudit: DirectoryParityAuditResult;
}

type AuditTabId =
    | 'duplicates'
    | 'missing_govweb'
    | 'orphaned_govweb'
    | 'abroad'
    | 'people';

const AUDIT_TAB_IDS: readonly AuditTabId[] = [
    'duplicates',
    'missing_govweb',
    'orphaned_govweb',
    'abroad',
    'people',
];

export default function DirectoriesAdminIndex({
    initialAudit,
}: DirectoriesAdminIndexProps) {
    const [audit, setAudit] = useState<DirectoryParityAuditResult>(initialAudit);
    const [refreshing, setRefreshing] = useState(false);

    // Host lookup tool
    const [lookupInput, setLookupInput] = useState('');
    const [searching, setSearching] = useState(false);
    const [lookupResult, setLookupResult] = useState<DirectoryHostLookupResult | null>(null);

    const [activeTab, setActiveTab] = useState<AuditTabId>('duplicates');
    const tabs = useTabList<AuditTabId>({
        ids: AUDIT_TAB_IDS,
        active: activeTab,
        onChange: setActiveTab,
    });

    const handleRefreshAudit = async () => {
        setRefreshing(true);
        try {
            const latest = await directoryParityAdminApi.parityAudit();
            setAudit(latest);
            notify.success('تم تحديث تقرير التدقيق.');
        } catch (err) {
            notify.error(apiErrorMessage(err));
        } finally {
            setRefreshing(false);
        }
    };

    const handleHostLookup = async (e: React.FormEvent) => {
        e.preventDefault();
        const trimmed = lookupInput.trim();
        if (!trimmed) return;

        setSearching(true);
        try {
            const res = await directoryParityAdminApi.hostLookup(trimmed);
            setLookupResult(res);
        } catch (err) {
            notify.error(apiErrorMessage(err));
        } finally {
            setSearching(false);
        }
    };

    const missingGovWebCount =
        audit.summary.missing_gov_web_from_official +
        audit.summary.missing_gov_web_from_govapps +
        audit.summary.missing_gov_web_from_tracked_sites;

    const peopleGapsCount =
        audit.summary.legacy_syofficial_people_entities +
        audit.summary.unlinked_promise_speakers +
        audit.summary.unlinked_candidates;

    const missingGovWebRows = [
        ...audit.missing_gov_web_from_official.map((row) => ({
            key: `off-${row.official_entity_id}`,
            source: 'الحسابات الرسمية',
            name: row.name_ar,
            url: row.url,
            host: row.canonical_host,
        })),
        ...audit.missing_gov_web_from_govapps.map((row) => ({
            key: `app-${row.gov_app_id}`,
            source: 'التطبيقات الحكومية',
            name: row.name_ar,
            url: row.url,
            host: row.canonical_host,
        })),
        ...audit.missing_gov_web_from_tracked_sites.map((row) => ({
            key: `site-${row.syrian_site_id}`,
            source: 'دليل المواقع',
            name: row.name,
            url: row.url,
            host: row.canonical_host,
        })),
    ];

    const peopleGapRows = [
        ...audit.legacy_syofficial_people_entities.map((row) => ({
            key: `leg-${row.official_entity_id}`,
            section: 'الحسابات الرسمية (أشخاص)',
            name: row.name_ar,
            target: row.linked_govt_official_slug ?? '—',
        })),
        ...audit.unlinked_promise_speakers.map((row) => ({
            key: `spk-${row.promise_speaker_id}`,
            section: 'أصحاب الوعود',
            name: row.name,
            target: row.suggested_govt_official_name_ar,
        })),
        ...audit.unlinked_candidates.map((row) => ({
            key: `cand-${row.candidate_id}`,
            section: 'مرشحو التقييم',
            name: row.name,
            target: row.suggested_govt_official_name_ar,
        })),
    ];

    const tabMeta: Record<AuditTabId, { label: string; count: number }> = {
        duplicates: {
            label: 'نطاقات مكررة في دليل المواقع',
            count: audit.summary.duplicate_syrian_site_hosts,
        },
        missing_govweb: {
            label: 'غير مرصودة في مرصد المواقع',
            count: missingGovWebCount,
        },
        orphaned_govweb: {
            label: 'روابط مرصد يتيمة',
            count: audit.summary.orphaned_gov_web_links,
        },
        abroad: {
            label: 'جهات الخارج غير المربوطة',
            count: audit.summary.unlinked_abroad_syrian_gov,
        },
        people: {
            label: 'شخصيات غير مربوطة بالسير الذاتية',
            count: peopleGapsCount,
        },
    };

    return (
        <AdminLayout
            title="تدقيق الأدلة وفحص النطاقات"
            subtitle="البحث عبر النطاقات الموحدة وتدقيق التطابق والروابط الناقصة بين الأدلة."
            activeSection="directories"
            actions={
                <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={refreshing}
                    onClick={handleRefreshAudit}
                >
                    <RefreshCw
                        className={`me-1.5 h-4 w-4 ${refreshing ? 'animate-spin' : ''}`}
                        aria-hidden="true"
                    />
                    {refreshing ? 'جارٍ التحديث…' : 'إعادة التدقيق'}
                </Button>
            }
        >
            {/* Host Lookup Tool */}
            <Card>
                <CardHeader className="pb-3">
                    <CardTitle className="flex items-center gap-2 text-base">
                        <Search className="h-4 w-4 text-primary" aria-hidden="true" />
                        فحص نطاق أو رابط عبر جميع الأدلة
                    </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                    <form onSubmit={handleHostLookup} className="flex flex-col gap-2 sm:flex-row">
                        <div className="flex-1">
                            <Label htmlFor="host-lookup-input" className="sr-only">
                                أدخل رابطاً أو اسم نطاق
                            </Label>
                            <Input
                                id="host-lookup-input"
                                dir="ltr"
                                value={lookupInput}
                                onChange={(e) => setLookupInput(e.target.value)}
                                placeholder="https://mofaex.gov.sy أو moct.gov.sy"
                            />
                        </div>
                        <Button type="submit" disabled={searching || lookupInput.trim() === ''}>
                            {searching ? 'جارٍ البحث…' : 'بحث'}
                        </Button>
                    </form>

                    {lookupResult && (
                        <div className="space-y-3 rounded-lg border border-border bg-muted/20 p-4">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="text-sm font-semibold">
                                    النطاق الموحد:{' '}
                                    <span dir="ltr" className="font-mono text-primary">
                                        {lookupResult.host}
                                    </span>
                                </div>
                                <Badge variant={lookupResult.found ? 'success' : 'secondary'}>
                                    {lookupResult.total_matches.toLocaleString('ar-SY-u-nu-latn')} نتيجة
                                </Badge>
                            </div>

                            {!lookupResult.found ? (
                                <p className="text-sm text-muted-foreground">
                                    لا توجد سجلات مطابقة لهذا النطاق في الأدلة.
                                </p>
                            ) : (
                                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                                    {lookupResult.official_entities.length > 0 && (
                                        <LookupBucket title="الحسابات الرسمية">
                                            {lookupResult.official_entities.map((item) => (
                                                <li key={item.id} className="text-xs">
                                                    <span className="font-semibold">{item.name_ar}</span>{' '}
                                                    <span className="text-muted-foreground">({item.id})</span>
                                                </li>
                                            ))}
                                        </LookupBucket>
                                    )}
                                    {lookupResult.gov_apps.length > 0 && (
                                        <LookupBucket title="التطبيقات الحكومية">
                                            {lookupResult.gov_apps.map((item) => (
                                                <li key={item.id} className="text-xs">
                                                    <span className="font-semibold">{item.name_ar}</span>{' '}
                                                    <span className="text-muted-foreground">({item.id})</span>
                                                </li>
                                            ))}
                                        </LookupBucket>
                                    )}
                                    {lookupResult.syrian_sites.length > 0 && (
                                        <LookupBucket title="دليل المواقع السورية">
                                            {lookupResult.syrian_sites.map((item) => (
                                                <li key={item.id} className="text-xs">
                                                    <span className="font-semibold">{item.name}</span>{' '}
                                                    <span className="text-muted-foreground">({item.slug})</span>
                                                </li>
                                            ))}
                                        </LookupBucket>
                                    )}
                                    {lookupResult.gov_web_sites.length > 0 && (
                                        <LookupBucket title="مرصد المواقع الحكومية">
                                            {lookupResult.gov_web_sites.map((item) => (
                                                <li key={item.id} className="text-xs">
                                                    <span className="font-semibold">{item.name_ar}</span>{' '}
                                                    <span className="text-muted-foreground">
                                                        ({item.slug} — {item.latest_health_status})
                                                    </span>
                                                </li>
                                            ))}
                                        </LookupBucket>
                                    )}
                                    {lookupResult.abroad_resources.length > 0 && (
                                        <LookupBucket title="السوريون في الخارج">
                                            {lookupResult.abroad_resources.map((item) => (
                                                <li key={item.id} className="text-xs">
                                                    <span className="font-semibold">{item.name_ar}</span>{' '}
                                                    <span className="text-muted-foreground">({item.slug})</span>
                                                </li>
                                            ))}
                                        </LookupBucket>
                                    )}
                                    {lookupResult.phonebook_entries.length > 0 && (
                                        <LookupBucket title="دليل الهاتف">
                                            {lookupResult.phonebook_entries.map((item) => (
                                                <li key={item.id} className="text-xs">
                                                    <span className="font-semibold">{item.name_ar}</span>{' '}
                                                    <span className="text-muted-foreground">({item.id})</span>
                                                </li>
                                            ))}
                                        </LookupBucket>
                                    )}
                                </div>
                            )}
                        </div>
                    )}
                </CardContent>
            </Card>

            {/* Parity Audit Report Tabs */}
            <section className="space-y-4">
                <div
                    {...tabs.tabListProps}
                    aria-label="أقسام تقرير تدقيق الأدلة"
                    className="flex flex-wrap gap-2 border-b border-border pb-3"
                >
                    {AUDIT_TAB_IDS.map((id) => {
                        const meta = tabMeta[id];
                        const isActive = activeTab === id;
                        return (
                            <button
                                key={id}
                                type="button"
                                {...tabs.tabProps(id)}
                                className={cn(
                                    'inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                                    isActive
                                        ? 'border-primary bg-primary/10 text-primary'
                                        : 'border-border bg-card text-muted-foreground hover:bg-muted/60 hover:text-foreground',
                                )}
                            >
                                <span>{meta.label}</span>
                                <Badge
                                    variant={meta.count > 0 ? 'warning' : 'secondary'}
                                    className="tabular-nums"
                                >
                                    {meta.count.toLocaleString('ar-SY-u-nu-latn')}
                                </Badge>
                            </button>
                        );
                    })}
                </div>

                {activeTab === 'duplicates' && (
                    <div {...tabs.panelProps('duplicates')}>
                        {audit.duplicate_syrian_site_hosts.length === 0 ? (
                            <DirectoryEmptyState
                                icon={CheckCircle2}
                                title="لا توجد نطاقات مكررة"
                                description="جميع المواقع في دليل المواقع السورية متسقة مع الحسابات الرسمية والتطبيقات."
                            />
                        ) : (
                            <ResponsiveTable
                                items={audit.duplicate_syrian_site_hosts}
                                getKey={(row) => row.syrian_site_id}
                                mobileLabel="النطاقات المكررة في دليل المواقع"
                                desktopHeader={
                                    <TableRow>
                                        <TableHead>الموقع في دليل المواقع</TableHead>
                                        <TableHead>النطاق</TableHead>
                                        <TableHead>المصدر المطابق</TableHead>
                                    </TableRow>
                                }
                                renderMobileItem={(row) => (
                                    <div className="space-y-1">
                                        <div className="font-medium text-foreground">{row.name}</div>
                                        <div dir="ltr" className="font-mono text-xs text-muted-foreground">
                                            {row.canonical_host}
                                        </div>
                                        <div className="text-xs">
                                            <Badge variant="secondary" className="me-1.5">
                                                {row.matched_source === 'official_entity' ? 'حساب رسمي' : 'تطبيق حكومي'}
                                            </Badge>
                                            {row.matched_name}
                                        </div>
                                    </div>
                                )}
                                renderDesktopRow={(row) => (
                                    <TableRow key={row.syrian_site_id}>
                                        <TableCell className="font-medium">{row.name}</TableCell>
                                        <TableCell dir="ltr" className="font-mono text-xs">
                                            {row.canonical_host}
                                        </TableCell>
                                        <TableCell className="text-xs">
                                            <Badge variant="secondary" className="me-1.5">
                                                {row.matched_source === 'official_entity' ? 'حساب رسمي' : 'تطبيق حكومي'}
                                            </Badge>
                                            {row.matched_name}
                                        </TableCell>
                                    </TableRow>
                                )}
                            />
                        )}
                    </div>
                )}

                {activeTab === 'missing_govweb' && (
                    <div {...tabs.panelProps('missing_govweb')} className="space-y-4">
                        {missingGovWebRows.length === 0 ? (
                            <DirectoryEmptyState
                                icon={CheckCircle2}
                                title="جميع المواقع المؤهلة مرصودة"
                                description="لا توجد مواقع حكومية مفقودة من مرصد المواقع الحكومية."
                            />
                        ) : (
                            <ResponsiveTable
                                items={missingGovWebRows}
                                getKey={(row) => row.key}
                                mobileLabel="المواقع غير المرصودة في مرصد المواقع الحكومية"
                                desktopHeader={
                                    <TableRow>
                                        <TableHead>المصدر</TableHead>
                                        <TableHead>الاسم</TableHead>
                                        <TableHead>الرابط</TableHead>
                                    </TableRow>
                                }
                                renderMobileItem={(row) => (
                                    <div className="space-y-1">
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="font-medium">{row.name}</span>
                                            <Badge variant="secondary">{row.source}</Badge>
                                        </div>
                                        <a
                                            href={row.url}
                                            target="_blank"
                                            rel="noreferrer"
                                            dir="ltr"
                                            className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                                        >
                                            {row.host}
                                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                                        </a>
                                    </div>
                                )}
                                renderDesktopRow={(row) => (
                                    <TableRow key={row.key}>
                                        <TableCell>
                                            <Badge variant="secondary">{row.source}</Badge>
                                        </TableCell>
                                        <TableCell className="font-medium">{row.name}</TableCell>
                                        <TableCell dir="ltr" className="text-xs">
                                            <a
                                                href={row.url}
                                                target="_blank"
                                                rel="noreferrer"
                                                className="inline-flex items-center gap-1 text-primary hover:underline"
                                            >
                                                {row.host}
                                                <ExternalLink className="h-3 w-3" aria-hidden="true" />
                                            </a>
                                        </TableCell>
                                    </TableRow>
                                )}
                            />
                        )}
                    </div>
                )}

                {activeTab === 'orphaned_govweb' && (
                    <div {...tabs.panelProps('orphaned_govweb')}>
                        {audit.orphaned_gov_web_links.length === 0 ? (
                            <DirectoryEmptyState
                                icon={CheckCircle2}
                                title="لا توجد روابط يتيمة"
                                description="جميع مواقع مرصد المواقع الحكومية مرتبطة بسجلات نشطة."
                            />
                        ) : (
                            <ResponsiveTable
                                items={audit.orphaned_gov_web_links}
                                getKey={(row) => row.gov_web_site_id}
                                mobileLabel="روابط المرصد اليتيمة"
                                desktopHeader={
                                    <TableRow>
                                        <TableHead>الموقع</TableHead>
                                        <TableHead>نوع الربط</TableHead>
                                        <TableHead>السبب</TableHead>
                                    </TableRow>
                                }
                                renderMobileItem={(row) => (
                                    <div className="space-y-1">
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="font-medium">{row.name_ar}</span>
                                            <Badge variant="destructive">
                                                {row.reason === 'missing' ? 'محذوف' : 'غير نشط'}
                                            </Badge>
                                        </div>
                                        <div dir="ltr" className="font-mono text-xs text-muted-foreground">
                                            {row.link_type}: {row.linked_id}
                                        </div>
                                    </div>
                                )}
                                renderDesktopRow={(row) => (
                                    <TableRow key={row.gov_web_site_id}>
                                        <TableCell className="font-medium">{row.name_ar}</TableCell>
                                        <TableCell dir="ltr" className="font-mono text-xs">
                                            {row.link_type}: {row.linked_id}
                                        </TableCell>
                                        <TableCell>
                                            <Badge variant="destructive">
                                                {row.reason === 'missing' ? 'محذوف' : 'غير نشط'}
                                            </Badge>
                                        </TableCell>
                                    </TableRow>
                                )}
                            />
                        )}
                    </div>
                )}

                {activeTab === 'abroad' && (
                    <div {...tabs.panelProps('abroad')}>
                        {audit.unlinked_abroad_syrian_gov.length === 0 ? (
                            <DirectoryEmptyState
                                icon={CheckCircle2}
                                title="لا توجد جهات غير مربوطة"
                                description="جميع البعثات والجهات الرسمية في دليل الخارج مربوطة بالحسابات الرسمية."
                            />
                        ) : (
                            <ResponsiveTable
                                items={audit.unlinked_abroad_syrian_gov}
                                getKey={(row) => row.abroad_resource_id}
                                mobileLabel="جهات الخارج غير المربوطة"
                                desktopHeader={
                                    <TableRow>
                                        <TableHead>الجهة في دليل الخارج</TableHead>
                                        <TableHead>النطاق</TableHead>
                                        <TableHead>الربط المقترح</TableHead>
                                    </TableRow>
                                }
                                renderMobileItem={(row) => (
                                    <div className="space-y-1">
                                        <div className="font-medium">{row.name_ar}</div>
                                        <div dir="ltr" className="font-mono text-xs text-muted-foreground">
                                            {row.canonical_host}
                                        </div>
                                    </div>
                                )}
                                renderDesktopRow={(row) => (
                                    <TableRow key={row.abroad_resource_id}>
                                        <TableCell className="font-medium">{row.name_ar}</TableCell>
                                        <TableCell dir="ltr" className="font-mono text-xs">
                                            {row.canonical_host}
                                        </TableCell>
                                        <TableCell dir="ltr" className="font-mono text-xs text-muted-foreground">
                                            {row.suggested_official_entity_id ?? '—'}
                                        </TableCell>
                                    </TableRow>
                                )}
                            />
                        )}
                    </div>
                )}

                {activeTab === 'people' && (
                    <div {...tabs.panelProps('people')}>
                        {peopleGapRows.length === 0 ? (
                            <DirectoryEmptyState
                                icon={CheckCircle2}
                                title="جميع الشخصيات مربوطة"
                                description="لا توجد شخصيات مكررة أو غير مربوطة بالسير الذاتية للمسؤولين."
                            />
                        ) : (
                            <ResponsiveTable
                                items={peopleGapRows}
                                getKey={(row) => row.key}
                                mobileLabel="شخصيات غير مربوطة بالسير الذاتية"
                                desktopHeader={
                                    <TableRow>
                                        <TableHead>القسم</TableHead>
                                        <TableHead>الاسم</TableHead>
                                        <TableHead>الملف المقترح في السير الذاتية</TableHead>
                                    </TableRow>
                                }
                                renderMobileItem={(row) => (
                                    <div className="space-y-1">
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="font-medium">{row.name}</span>
                                            <Badge variant="secondary">{row.section}</Badge>
                                        </div>
                                        <div className="text-xs text-muted-foreground">{row.target}</div>
                                    </div>
                                )}
                                renderDesktopRow={(row) => (
                                    <TableRow key={row.key}>
                                        <TableCell>
                                            <Badge variant="secondary">{row.section}</Badge>
                                        </TableCell>
                                        <TableCell className="font-medium">{row.name}</TableCell>
                                        <TableCell className="text-xs">{row.target}</TableCell>
                                    </TableRow>
                                )}
                            />
                        )}
                    </div>
                )}
            </section>
        </AdminLayout>
    );
}

function LookupBucket({
    title,
    children,
}: {
    title: string;
    children: React.ReactNode;
}) {
    return (
        <div className="rounded-lg border border-border bg-card p-3">
            <h3 className="text-xs font-semibold text-muted-foreground">{title}</h3>
            <ul className="mt-2 space-y-1">{children}</ul>
        </div>
    );
}
