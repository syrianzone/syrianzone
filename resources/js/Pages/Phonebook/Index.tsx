import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, usePage } from '@inertiajs/react';
import {
    Phone, MessageSquarePlus, Copy, Check, ExternalLink, Search, Info, Settings, PencilLine, MapPin
} from 'lucide-react';
import { SectionHeading } from '@/Components/brand/SectionHeading';
import { Card, CardContent } from "@/Components/ui/card";
import { Button } from "@/Components/ui/button";
import { Badge } from "@/Components/ui/badge";
import { WhatsAppIcon } from "@/Components/Icons/WhatsAppIcon";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/Components/ui/accordion";
import {
    Table,
    TableBody,
    TableCell,
    TableHead,
    TableHeader,
    TableRow,
} from "@/Components/ui/table";
import MainLayout from '@/Layouts/MainLayout';
import { useCanAny } from '@/Lib/useCan';
import { trackEvent } from '@/Lib/analyticsConsent';
import { copyText } from '@/Lib/copy';
import { matchesFilterText } from '@/Lib/smartFilterSearch';
import { toWesternDigits } from '@/Lib/arabic';
import { formatGregorianSyrianShort } from '@/Lib/syrian-date';
import type { PhonebookCategory, PhonebookEntry } from '@/Domain/phonebook/types';
import { GOVERNORATES } from '@/Domain/geography/governorates';
import type { SuggestionCategoryOption, SuggestionTargetOption } from '@/Domain/suggestions/types';
import DirectoryEmptyState from '@/Components/directory/DirectoryEmptyState';
import { DirectoryFacetFilter } from '@/Components/directory/DirectoryFacetFilter';
import { ResponsiveTable } from '@/Components/directory/ResponsiveTable';
import DirectoryResultCount from '@/Components/directory/DirectoryResultCount';
import { DirectorySearch } from '@/Components/directory/DirectorySearch';
const DirectorySuggestionDialog = React.lazy(() => import('@/Domain/suggestions/DirectorySuggestionDialog'));
import { useAutoOpenSuggestion } from '@/Domain/suggestions/useAutoOpenSuggestion';
import DirectoryViewToggle from '@/Components/directory/DirectoryViewToggle';
import { ProgressiveListFooter } from '@/Components/directory/ProgressiveListFooter';
import { useDirectory, type DirectoryFacet } from '@/Components/directory/useDirectory';
import { cn } from '@/Lib/utils';
import { useProgressiveList } from '@/Lib/useProgressiveList';
import { CardGrid, PageBody, PageHeader } from '@/Components/layout';

interface PhonebookProps {
    initialData: PhonebookEntry[];
    /** The server's active categories, in display order. */
    categories?: PhonebookCategory[];
    /** The day (YYYY-MM-DD) all the numbers were last checked against their sources. */
    verifiedAt?: string | null;
}

/** `011-222 3334`, `+963 …`, `0912…` and `٠٩١٢…` are the same number to a reader. */
const stripNumber = (value: string) => toWesternDigits(value).replace(/[\s\-()+]/g, '');

const normalizeSyrianTrunk = (digits: string) => {
    if (digits.startsWith('00963') && digits.length >= 12) return digits.slice(5);
    if (digits.startsWith('963') && digits.length >= 10) return digits.slice(3);
    if (digits.startsWith('0') && digits.length >= 9) return digits.slice(1);
    return digits;
};

const categoryKey = (entry: PhonebookEntry) => (entry.category_en ?? '').toLowerCase().replace(/\s+/g, '_');

const isShortCode = (number: string) => {
    const clean = stripNumber(number);
    return clean.length === 3 && /^\d+$/.test(clean);
};

const searchPhonebook = (item: PhonebookEntry, query: string) => {
    if (
        matchesFilterText(
            [item.name_ar, item.name_en ?? '', item.category_ar ?? '', item.category_en ?? ''].join(' '),
            query,
        )
    ) {
        return true;
    }
    const cleanQuery = stripNumber(query);
    if (cleanQuery === '') return false;
    const cleanItem = stripNumber(item.number);
    return (
        cleanItem.includes(cleanQuery) ||
        normalizeSyrianTrunk(cleanItem).includes(normalizeSyrianTrunk(cleanQuery))
    );
};

/** Short service numbers (110/113…) first, otherwise the server's order. */
const shortCodesFirst = (a: PhonebookEntry, b: PhonebookEntry) => {
    if (isShortCode(a.number) === isShortCode(b.number)) return 0;
    return isShortCode(a.number) ? -1 : 1;
};

function formatPhoneCount(count: number): string {
    if (count === 1) return 'رقم واحد';
    if (count === 2) return 'رقمان';
    const mod100 = count % 100;
    if (mod100 >= 3 && mod100 <= 10) return `${count} أرقام`;
    if (mod100 === 0 || mod100 === 1 || mod100 === 2) return `${count} رقم`;
    return `${count} رقماً`;
}

export default function Index({ initialData, categories: serverCategories = [], verifiedAt = null }: PhonebookProps) {
    const page = usePage();
    // Server-resolved capabilities (role implications already applied), not the
    // raw permissions array.
    const canManage = useCanAny()('phonebook.edit', 'phonebook.create');

    // A shared search link carries `?q=`. It is read from the page URL, which
    // the server and the browser both have, so the list is filtered in the
    // server-rendered HTML and the first client render matches it.
    const initialQuery = new URLSearchParams(page.url.split('?')[1] ?? '').get('q') ?? '';
    const [viewMode, setViewMode] = useState<'grid' | 'table'>('table');
    const [copiedId, setCopiedId] = useState<string | null>(null);
    const copiedTimerRef = useRef<number | null>(null);

    useEffect(() => () => {
        if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
    }, []);

    // The chips are the server's active categories in its own order, so a chip
    // and the admin row it edits name the same thing (`category_id`). Only a
    // page that arrives without them (an empty cache) derives them from the rows.
    const facets = useMemo<DirectoryFacet<PhonebookEntry>[]>(() => {
        if (serverCategories.length > 0) {
            return [{
                key: 'category',
                label: 'الفئة',
                options: serverCategories.map(cat => ({ value: cat.id, label: cat.label_ar })),
                valueOf: (entry) => entry.category_id,
            }];
        }

        const derived = new Map<string, string>();
        initialData.forEach(item => {
            if (item.category_en) {
                derived.set(categoryKey(item), item.category_ar ?? item.category_en);
            }
        });

        return [{
            key: 'category',
            label: 'الفئة',
            options: Array.from(derived.entries()).map(([value, label]) => ({ value, label })),
            valueOf: categoryKey,
        }];
    }, [serverCategories, initialData]);

    const directory = useDirectory<PhonebookEntry>({
        items: initialData,
        search: searchPhonebook,
        facets,
        sort: shortCodesFirst,
        initialQuery,
    });

    const progressive = useProgressiveList(directory.results, {
        initial: 25,
        step: 30,
        resetKey: `${directory.query}|${JSON.stringify(directory.value.filters)}|${viewMode}`,
    });

    // The full index, one group per category in the filter's order.
    const indexGroups = useMemo(() => {
        const [facet] = facets;
        const groups = new Map(
            facet.options.map((option) => [option.value, { label: option.label, items: [] as PhonebookEntry[] }]),
        );
        directory.results.forEach((item) => {
            const key = String(facet.valueOf(item) ?? '');
            const group = groups.get(key) ?? { label: item.category_ar ?? '', items: [] };
            group.items.push(item);
            groups.set(key, group);
        });
        return Array.from(groups, ([key, group]) => ({ key, ...group })).filter((group) => group.items.length > 0);
    }, [facets, directory.results]);

    const trackContact = (action: 'call' | 'whatsapp' | 'copy', item: PhonebookEntry) => {
        trackEvent('phonebook_contact_action', {
            action,
            category: item.category_en ? categoryKey(item) : item.category_id || undefined,
        });
    };

    const handleCopy = async (item: PhonebookEntry) => {
        if (!await copyText(item.number)) return;
        trackContact('copy', item);
        setCopiedId(item.id);
        // Restart the window on every copy so an older timer can't clear a newer tick.
        if (copiedTimerRef.current !== null) window.clearTimeout(copiedTimerRef.current);
        copiedTimerRef.current = window.setTimeout(() => setCopiedId(null), 2000);
    };

    const getTelUrl = (number: string) => {
        return `tel:${number.replace(/[\s\-\(\)]/g, '')}`;
    };

    const getWhatsAppUrl = (number: string) => {
        let cleaned = number.replace(/[\s\-\(\)]/g, '');
        if (cleaned.startsWith('00')) {
            cleaned = cleaned.substring(2);
        } else if (cleaned.startsWith('+')) {
            cleaned = cleaned.substring(1);
        }
        if (cleaned.startsWith('09') && cleaned.length === 10) {
            cleaned = '963' + cleaned.substring(1);
        }
        return `https://wa.me/${cleaned}`;
    };

    const renderWhatsApp = (item: PhonebookEntry, className: string) => item.is_whatsapp ? (
        <Button asChild variant="ghost" size="icon" className={cn("shrink-0 text-success hover:bg-success/10 hover:text-success", className)}>
            <a
                href={getWhatsAppUrl(item.number)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => trackContact('whatsapp', item)}
                aria-label={`مراسلة ${item.name_ar} عبر واتساب (تفتح في نافذة جديدة)`}
                title="مراسلة عبر واتساب"
            >
                <WhatsAppIcon className="h-4 w-4" />
            </a>
        </Button>
    ) : null;

    /** Calling is the main action; WhatsApp and copy sit beside it. */
    const renderContact = (item: PhonebookEntry) => (
        <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline" className="h-11 flex-auto gap-2 px-3">
                <a
                    href={getTelUrl(item.number)}
                    onClick={() => trackContact('call', item)}
                    aria-label={`اتصال هاتفي بـ ${item.name_ar} ${item.number}`}
                >
                    <Phone className="h-4 w-4 text-primary" aria-hidden="true" />
                    <bdi dir="ltr" className="font-mono text-base font-extrabold tabular-nums">{item.number}</bdi>
                </a>
            </Button>
            {renderWhatsApp(item, "h-11 w-11 border border-success/30")}
            <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => handleCopy(item)}
                className="h-11 w-11 shrink-0 text-muted-foreground hover:text-foreground"
                aria-label={`نسخ رقم ${item.name_ar} ${item.number}`}
                title="نسخ الرقم"
            >
                {copiedId === item.id ? (
                    <Check className="h-4 w-4 text-success" aria-hidden="true" />
                ) : (
                    <Copy className="h-4 w-4" aria-hidden="true" />
                )}
            </Button>
        </div>
    );

    const renderSource = (item: PhonebookEntry) => item.source_url?.trim() ? (
        <a
            href={item.source_url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-primary hover:underline"
        >
            <span>المصدر<span className="sr-only">: {item.name_ar} (يفتح في نافذة جديدة)</span></span>
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
        </a>
    ) : null;

    const renderEdit = (item: PhonebookEntry) => (
        <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => openEditSuggestion(item)}
            aria-label={`اقتراح تعديل — ${item.name_ar}`}
            title="اقتراح تعديل"
            className="-me-2 -mt-1.5 h-9 w-9 shrink-0 text-muted-foreground hover:text-primary"
        >
            <PencilLine className="h-4 w-4" aria-hidden="true" />
        </Button>
    );

    const [suggestionOpen, setSuggestionOpen] = useState(false);
    const [suggestionTarget, setSuggestionTarget] = useState<SuggestionTargetOption | null>(null);

    const suggestionTargets = useMemo<SuggestionTargetOption[]>(
        () =>
            initialData.map((item) => ({
                id: item.id,
                label: item.name_ar,
                subtitle: item.number,
            })),
        [initialData],
    );

    useAutoOpenSuggestion((targetId) => {
        setSuggestionTarget(targetId ? suggestionTargets.find((t) => t.id === targetId) ?? null : null);
        setSuggestionOpen(true);
    });

    const suggestionCategories = useMemo<SuggestionCategoryOption[]>(
        () => serverCategories.map((cat) => ({ id: cat.id, label: cat.label_ar })),
        [serverCategories],
    );

    const openAddSuggestion = () => {
        setSuggestionTarget(null);
        setSuggestionOpen(true);
    };

    const openEditSuggestion = (item: PhonebookEntry) => {
        setSuggestionTarget({
            id: item.id,
            label: item.name_ar,
            subtitle: item.number,
        });
        setSuggestionOpen(true);
    };

    return (
        <MainLayout>
            

            <div
                className="min-h-dvh text-foreground transition-colors"
                dir="rtl"
                style={{ fontFamily: "var(--site-font, inherit)" }}
            >
                <PageHeader
                    title="دليل الهاتف والواتساب"
                    description="أرقام التواصل والشكاوى والطوارئ للجهات الرسمية والخدمية السورية."
                    footer={verifiedAt && initialData.length > 0 && (
                        <p className="text-xs text-muted-foreground">
                            آخر مراجعة شاملة للأرقام:{' '}
                            <time dateTime={verifiedAt}>{formatGregorianSyrianShort(verifiedAt)}</time>
                        </p>
                    )}
                    divider
                    actions={
                        <>
                            {canManage && (
                                <Button asChild variant="ghost" size="sm" className="h-9">
                                    <a href="/admin/phonebook">
                                        <Settings className="h-4 w-4" aria-hidden="true" />
                                        <span>إدارة الدليل</span>
                                    </a>
                                </Button>
                            )}
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-9 bg-card shadow-none"
                                onClick={openAddSuggestion}
                            >
                                <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
                                <span>اقتراح تعديل</span>
                            </Button>
                        </>
                    }
                />

                <PageBody className="pt-6">
                    <div className="mb-4 flex flex-col gap-2.5 sm:flex-row sm:items-center">
                        <DirectorySearch
                            className="sm:max-w-xs"
                            value={directory.query}
                            onChange={directory.setQuery}
                            placeholder="ابحث بالجهة أو القسم أو الرقم…"
                            ariaLabel="ابحث بالجهة أو القسم أو رقم الهاتف"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2 sm:flex-1">
                            <DirectoryFacetFilter
                                label="الفئة"
                                options={facets[0].options}
                                value={directory.filters.category ?? []}
                                onChange={(next) => directory.setFilters({ ...directory.filters, category: next })}
                            />
                            <div className="flex items-center gap-3 sm:ms-auto">
                                <DirectoryResultCount className="text-xs tabular-nums">
                                    {directory.results.length > 0
                                        ? formatPhoneCount(directory.results.length)
                                        : 'لا توجد نتائج'}
                                </DirectoryResultCount>
                                <DirectoryViewToggle value={viewMode} onChange={setViewMode} />
                            </div>
                        </div>
                    </div>

                    {directory.results.length === 0 ? (
                        <DirectoryEmptyState
                            icon={Search}
                            title="لا توجد أرقام مطابقة"
                            description="جرّب تعديل كلمات البحث أو خيارات التصفية."
                            directory={directory}
                        />
                    ) : viewMode === 'grid' ? (
                        
                        <>
                        <CardGrid>
                            {progressive.visibleItems.map(item => (
                                <Card key={item.id} className="sz-cv-auto border border-border bg-card transition-all hover:shadow-md">
                                    <CardContent className="flex h-full flex-col gap-3 p-4">
                                        <div className="flex items-start justify-between gap-2">
                                            <div className="min-w-0">
                                                <h2 className="text-sm font-bold leading-snug text-foreground">
                                                    {item.name_ar}
                                                </h2>
                                                {item.name_en && (
                                                    <p className="mt-1 text-xs text-muted-foreground">
                                                        <bdi dir="ltr">{item.name_en}</bdi>
                                                    </p>
                                                )}
                                            </div>
                                            {renderEdit(item)}
                                        </div>

                                        <div className="mt-auto space-y-2">
                                            {renderContact(item)}
                                            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                                                <span className="min-w-0 text-xs text-muted-foreground">{item.category_ar}</span>
                                                {renderSource(item)}
                                            </div>
                                        </div>
                                    </CardContent>
                                </Card>
                            ))}
                        </CardGrid>
                        <ProgressiveListFooter
                            hasMore={progressive.hasMore}
                            remaining={progressive.remaining}
                            onShowMore={progressive.showMore}
                            sentinelRef={progressive.sentinelRef}
                        />
                        </>
                    ) : (
                        <>
                        <ResponsiveTable
                            items={progressive.visibleItems}
                            getKey={(item) => item.id}
                            mobileLabel="قائمة أرقام الهاتف"
                            headerClassName="bg-muted"
                            renderMobileItem={(item) => (
                                <>
                                    <div className="flex items-start justify-between gap-3">
                                        <div className="min-w-0 flex-1">
                                            <span className="block text-sm font-bold leading-snug text-foreground">
                                                {item.name_ar}
                                            </span>
                                            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                                                <span className="text-xs text-muted-foreground">{item.category_ar}</span>
                                                {renderSource(item)}
                                            </div>
                                        </div>
                                        {renderEdit(item)}
                                    </div>
                                    {renderContact(item)}
                                </>
                            )}
                            desktopHeader={
                                <TableRow>
                                    <TableHead className="text-start font-bold text-foreground">الجهة أو القسم</TableHead>
                                    <TableHead className="text-start font-bold text-foreground">الرقم</TableHead>
                                    <TableHead className="text-start font-bold text-foreground">المصدر</TableHead>
                                    <TableHead className="text-start font-bold text-foreground">الإجراءات</TableHead>
                                </TableRow>
                            }
                            renderDesktopRow={(item) => (
                                <TableRow key={item.id} className="hover:bg-muted/50">
                                    <TableCell className="font-medium">
                                        <div>
                                            <span className="text-foreground font-bold text-sm block">{item.name_ar}</span>
                                            <span className="text-xs text-muted-foreground font-normal">{item.category_ar}</span>
                                        </div>
                                    </TableCell>
                                    <TableCell>
                                        <span className="flex items-center gap-2">
                                            <bdi dir="ltr" className="font-mono text-sm font-extrabold tabular-nums text-foreground">{item.number}</bdi>
                                            {item.is_whatsapp && (
                                                <Badge className="border border-success/20 bg-success/10 text-xs font-semibold text-success">
                                                    واتساب
                                                </Badge>
                                            )}
                                        </span>
                                    </TableCell>
                                    <TableCell>
                                        {item.source_url && item.source_url.trim() ? (
                                            <a
                                                href={item.source_url}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="text-xs text-primary hover:underline inline-flex items-center gap-1 font-semibold whitespace-nowrap"
                                            >
                                                <span>عرض المصدر<span className="sr-only">: {item.name_ar} (يفتح في نافذة جديدة)</span></span>
                                                <ExternalLink className="h-3 w-3" aria-hidden="true" />
                                            </a>
                                        ) : (
                                            <span className="text-xs text-muted-foreground font-normal">-</span>
                                        )}
                                    </TableCell>
                                    <TableCell>
                                        <div className="flex items-center gap-1.5">
                                            <Button aria-label={`نسخ رقم ${item.name_ar} ${item.number}`}
                                                variant="ghost"
                                                size="icon"
                                                onClick={() => handleCopy(item)}
                                                className="h-8 w-8 text-muted-foreground hover:text-foreground"
                                                title="نسخ الرقم"
                                            >
                                                {copiedId === item.id ? (
                                                    <Check className="h-4 w-4 text-success" aria-hidden="true" />
                                                ) : (
                                                    <Copy className="h-4 w-4" aria-hidden="true" />
                                                )}
                                            </Button>

                                            <Button aria-label={`اتصال هاتفي بـ ${item.name_ar}`}
                                                variant="ghost"
                                                size="icon"
                                                asChild
                                                className="h-8 w-8 text-primary hover:text-primary/80"
                                                title="اتصال هاتفي"
                                            >
                                                <a href={getTelUrl(item.number)} onClick={() => trackContact('call', item)}>
                                                    <Phone className="h-4 w-4" aria-hidden="true" />
                                                </a>
                                            </Button>

                                            {renderWhatsApp(item, "h-8 w-8")}

                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="icon"
                                                onClick={() => openEditSuggestion(item)}
                                                aria-label={`اقتراح تعديل — ${item.name_ar}`}
                                                title="اقتراح تعديل"
                                                className="h-8 w-8 text-muted-foreground hover:text-primary"
                                            >
                                                <PencilLine className="h-4 w-4" aria-hidden="true" />
                                            </Button>
                                        </div>
                                    </TableCell>
                                </TableRow>
                            )}
                        />
                        <ProgressiveListFooter
                            hasMore={progressive.hasMore}
                            remaining={progressive.remaining}
                            onShowMore={progressive.showMore}
                            sentinelRef={progressive.sentinelRef}
                        />
                        </>
                    )}

                    <Card className="border-border bg-muted/20 shadow-xs p-5 mt-8">
                        <div className="flex gap-3.5 items-start text-xs text-muted-foreground leading-relaxed">
                            <Info className="h-5 w-5 text-primary shrink-0 mt-0.5" aria-hidden="true" />
                            <div>
                                <span className="font-bold text-foreground block mb-1">ملاحظات حول أرقام الدليل الخدمي:</span>
                                جُمع هذا الدليل ودُقّق من القرارات والبيانات الرسمية الصادرة عن الوزارات ومجالس المحافظات السورية. يرجى الملاحظة أن بعض الأرقام مخصصة للتواصل عبر قنوات المراسلة الفورية (مثل واتساب)، بينما تعمل الأرقام المختصرة وخطوط الهاتف الأرضي للاستجابة السريعة على مستوى الشبكات المحلية.
                            </div>
                        </div>
                    </Card>

                    <nav
                        aria-label="أرقام الطوارئ والخدمات حسب المحافظة"
                        className="mt-6 rounded-2xl border border-border bg-card/60 p-4 sm:p-5"
                    >
                        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 text-sm font-bold text-foreground">
                                <MapPin className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                                <span>أرقام الطوارئ والخدمات حسب المحافظة</span>
                            </div>
                            <Link
                                href="/governorates"
                                className="text-xs font-semibold text-primary hover:underline"
                            >
                                دليل المحافظات السورية
                            </Link>
                        </div>
                        <ul className="flex flex-wrap gap-2">
                            {GOVERNORATES.map((g) => (
                                <li key={g.id}>
                                    <Link
                                        href={`/governorates/${g.id}#phonebook`}
                                        className="inline-flex min-h-9 items-center rounded-lg border border-border/70 bg-background/70 px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-primary/40 hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                    >
                                        طوارئ {g.nameAr}
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </nav>

                    {progressive.hasMore && (
                        <section
                            aria-labelledby="all-phonebook-index-heading"
                            className="mt-8 border-t border-border pt-8 [content-visibility:auto] [contain-intrinsic-size:auto_600px]"
                        >
                            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                                <SectionHeading id="all-phonebook-index-heading">فهرس أرقام الطوارئ والجهات الرسمية</SectionHeading>
                                <span className="text-xs tabular-nums text-muted-foreground">
                                    {formatPhoneCount(directory.results.length)}
                                </span>
                            </div>
                            <Accordion type="multiple" className="grid items-start gap-2 space-y-0 sm:grid-cols-2 lg:grid-cols-3">
                                {indexGroups.map((group) => (
                                    <AccordionItem key={group.key} value={group.key}>
                                        <AccordionTrigger>
                                            <h3 className="min-w-0 flex-1 text-sm font-bold leading-snug">{group.label}</h3>
                                            <span className="shrink-0 text-xs font-normal tabular-nums text-muted-foreground">
                                                {formatPhoneCount(group.items.length)}
                                            </span>
                                        </AccordionTrigger>
                                        <AccordionContent className="py-1">
                                            <ul className="divide-y divide-border/60 text-sm">
                                                {group.items.map((item) => (
                                                    <li key={item.id} className="flex items-center justify-between gap-3">
                                                        <span className="min-w-0 py-2 text-foreground">{item.name_ar}</span>
                                                        <span className="flex shrink-0 items-center gap-1">
                                                            {renderWhatsApp(item, "h-11 w-11")}
                                                            <a
                                                                href={getTelUrl(item.number)}
                                                                onClick={() => trackContact('call', item)}
                                                                aria-label={`اتصال هاتفي بـ ${item.name_ar} ${item.number}`}
                                                                className="inline-flex min-h-11 items-center gap-1.5 font-mono font-semibold tabular-nums text-primary hover:underline"
                                                            >
                                                                <Phone className="h-4 w-4" aria-hidden="true" />
                                                                <bdi dir="ltr">{item.number}</bdi>
                                                            </a>
                                                        </span>
                                                    </li>
                                                ))}
                                            </ul>
                                        </AccordionContent>
                                    </AccordionItem>
                                ))}
                            </Accordion>
                        </section>
                    )}

                </PageBody>

            </div>

            {suggestionOpen && (
                <React.Suspense fallback={null}>
                    <DirectorySuggestionDialog
                        module="phonebook"
                        open={suggestionOpen}
                        onOpenChange={setSuggestionOpen}
                        defaultKind={suggestionTarget ? 'edit' : 'add'}
                        fixedTarget={suggestionTarget}
                        targets={suggestionTargets}
                        categories={suggestionCategories}
                    />
                </React.Suspense>
            )}
        </MainLayout>
    );
}
