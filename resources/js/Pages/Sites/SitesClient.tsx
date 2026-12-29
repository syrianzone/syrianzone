import { useEffect, useMemo, useState } from 'react';
import { Link } from '@inertiajs/react';
import { ArrowUpLeft, ChevronLeft, Search, Globe, ExternalLink, PencilLine, Plus } from 'lucide-react';
import { Button } from "@/Components/ui/button";
import { TableCell, TableHead, TableRow } from "@/Components/ui/table";
import { Badge } from "@/Components/ui/badge";
import type { Website } from './types';
import { DirectoryCard, DirectoryCardGrid } from '@/Components/directory/DirectoryCard';
import DirectoryEmptyState from '@/Components/directory/DirectoryEmptyState';
import { DirectoryFacetFilter } from '@/Components/directory/DirectoryFacetFilter';
import { ResponsiveTable } from '@/Components/directory/ResponsiveTable';
import DirectoryLoadMore from '@/Components/directory/DirectoryLoadMore';
import DirectoryResultCount from '@/Components/directory/DirectoryResultCount';
import { DirectorySearch } from '@/Components/directory/DirectorySearch';
import DirectoryViewToggle from '@/Components/directory/DirectoryViewToggle';
import { useDirectory, type DirectoryFacet } from '@/Components/directory/useDirectory';
import { PageBody, PageHeader } from '@/Components/layout';
import DirectorySuggestionDialog from '@/Domain/suggestions/DirectorySuggestionDialog';
import type { SuggestionCategoryOption, SuggestionTargetOption } from '@/Domain/suggestions/types';
import { useAutoOpenSuggestion } from '@/Domain/suggestions/useAutoOpenSuggestion';

interface SitesClientProps {
    initialWebsites: Website[];
}

const ITEMS_PER_PAGE = 24;

function formatSiteTotal(count: number): string {
    if (count === 1) return 'موقع واحد';
    if (count === 2) return 'موقعين';
    const mod100 = count % 100;
    if (mod100 >= 3 && mod100 <= 10) return `${count} مواقع`;
    if (mod100 === 0 || mod100 === 1 || mod100 === 2) return `${count} موقع`;
    return `${count} موقعاً`;
}

const getTypeDisplayName = (type: string) => {
    if (type.includes('مدونة شخصية')) return 'المدونات الشخصية';
    if (type.includes('شركة') || type.includes('مبادرة')) return 'المواقع التعريفية';
    if (type.includes('مجلة') || type.includes('إخباري')) return 'المدونات والمواقع الإخبارية';
    return type;
};

const getFaviconUrl = (url: string) => {
    try {
        const domain = new URL(url).hostname;
        return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64`;
    } catch {
        return '';
    }
};

/** The list comes from an external sheet: only ever link to http(s) URLs. */
const safeSiteUrl = (url: string): string | null => {
    try {
        const parsed = new URL(url);
        return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null;
    } catch {
        return null;
    }
};

const getSiteIconUrl = (site: Website) => {
    const custom = site.icon_url ? safeSiteUrl(site.icon_url) : null;
    return custom ?? getFaviconUrl(site.url);
};

const siteSearchText = (site: Website) =>
    `${site.name} ${site.description} ${site.url} ${(site.tags ?? []).join(' ')}`;

const isEditableSiteRow = (site: Website): boolean => !site.source || site.source === 'site';

interface ProjectedSourceLink {
    href: string;
    label: string;
    ariaLabel: string;
}

const getProjectedSourceLink = (site: Website): ProjectedSourceLink | null => {
    if (site.source === 'official_entity') {
        return {
            href: '/syofficial',
            label: 'عرض في الحسابات الرسمية',
            ariaLabel: `عرض ${site.name} في الحسابات الرسمية`,
        };
    }

    if (site.source === 'gov_app') {
        const href =
            site.source_id && /^[a-z0-9-]+$/.test(site.source_id)
                ? `/govapps/${site.source_id}`
                : '/govapps';

        return {
            href,
            label: 'عرض في التطبيقات الحكومية',
            ariaLabel: `عرض ${site.name} في التطبيقات الحكومية`,
        };
    }

    return null;
};

const TYPE_FACET: DirectoryFacet<Website> = {
    key: 'type',
    label: 'النوع',
    options: [],
    valueOf: (site) => site.type,
};

const TAGS_FACET: DirectoryFacet<Website> = {
    key: 'tags',
    label: 'الوسوم',
    selectionMode: 'multiple',
    options: [],
    valueOf: (site) => site.tags ?? [],
};

export default function SitesClient({ initialWebsites }: SitesClientProps) {
    const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');
    const [suggestOpen, setSuggestOpen] = useState(false);
    const [suggestTarget, setSuggestTarget] = useState<SuggestionTargetOption | null>(null);

    const categories = useMemo(
        () => Array.from(new Set(initialWebsites.map(w => w.type).filter(Boolean))).sort(),
        [initialWebsites],
    );
    const allTags = useMemo(
        () =>
            Array.from(
                new Set(initialWebsites.flatMap((w) => w.tags ?? []).map((t) => t.trim()).filter(Boolean)),
            ).sort(),
        [initialWebsites],
    );
    const facets = useMemo<DirectoryFacet<Website>[]>(
        () => [
            { ...TYPE_FACET, options: categories.map(type => ({ value: type, label: getTypeDisplayName(type) })) },
            ...(allTags.length > 0
                ? [{ ...TAGS_FACET, options: allTags.map((tag) => ({ value: tag, label: tag })) }]
                : []),
        ],
        [categories, allTags],
    );
    const suggestionCategories = useMemo<SuggestionCategoryOption[]>(
        () => categories.map((type) => ({ id: type, label: getTypeDisplayName(type) })),
        [categories],
    );
    const suggestionTargets = useMemo<SuggestionTargetOption[]>(
        () =>
            initialWebsites
                .filter(isEditableSiteRow)
                .map((site) => ({ id: site.id, label: site.name, subtitle: site.url })),
        [initialWebsites],
    );

    useAutoOpenSuggestion((targetId) => {
        if (targetId) {
            const match = suggestionTargets.find((t) => t.id === targetId) ?? null;
            setSuggestTarget(match);
        } else {
            setSuggestTarget(null);
        }
        setSuggestOpen(true);
    });

    const openAddSuggestion = () => {
        setSuggestTarget(null);
        setSuggestOpen(true);
    };

    const openEditSuggestion = (site: Website) => {
        if (!isEditableSiteRow(site)) return;
        setSuggestTarget({ id: site.id, label: site.name, subtitle: site.url });
        setSuggestOpen(true);
    };

    const directory = useDirectory<Website>({
        items: initialWebsites,
        searchText: siteSearchText,
        facets,
        pageSize: ITEMS_PER_PAGE,
    });
    const setDirectoryQuery = directory.setQuery;
    useEffect(() => {
        const q = new URLSearchParams(window.location.search).get('q');
        if (!q) return;
        setDirectoryQuery(q);
        // Consume the one-shot param so clearing the search survives a reload.
        const url = new URL(window.location.href);
        url.searchParams.delete('q');
        window.history.replaceState(window.history.state, '', url);
    }, [setDirectoryQuery]);

    return (
        <div className="min-h-dvh transition-colors" dir="rtl">
            <PageHeader
                title="المواقع السورية"
                description="قاعدة بيانات المواقع السورية مصنفة حسب القطاعات."
                divider
                actions={
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-9 bg-card shadow-none"
                        onClick={openAddSuggestion}
                    >
                        <Plus size={16} aria-hidden="true" />
                        <span>إضافة موقع</span>
                    </Button>
                }
            />

            <PageBody className="pt-6">
                <div className="mb-4 flex flex-col gap-2.5 sm:flex-row sm:items-center">
                    <DirectorySearch
                        className="sm:max-w-xs"
                        value={directory.query}
                        onChange={directory.setQuery}
                        placeholder="ابحث في المواقع السورية..."
                        ariaLabel="ابحث في المواقع السورية"
                    />
                    <div className="flex flex-wrap items-center gap-2 sm:flex-1">
                        <DirectoryFacetFilter
                            label="النوع"
                            options={facets[0].options}
                            value={directory.filters.type ?? []}
                            onChange={(next) => directory.setFilters({ ...directory.filters, type: next })}
                        />
                        {allTags.length > 0 && facets[1] && (
                            <DirectoryFacetFilter
                                label="الوسوم"
                                options={facets[1].options}
                                value={directory.filters.tags ?? []}
                                onChange={(next) => directory.setFilters({ ...directory.filters, tags: next })}
                            />
                        )}
                    </div>
                </div>
                <div className="flex flex-col sm:flex-row justify-between items-center mb-6 gap-4">
                    <DirectoryResultCount>
                        {directory.results.length === 0
                            ? 'لا توجد نتائج مطابقة'
                            : `عرض ${directory.shown} من أصل ${formatSiteTotal(directory.results.length)}`}
                    </DirectoryResultCount>

                    <div className="flex items-center gap-4">
                        <div className="flex items-center gap-2">
                            <span className="text-sm text-muted-foreground">عرض:</span>
                            <DirectoryViewToggle value={viewMode} onChange={setViewMode} className="shadow-xs" />
                        </div>
                    </div>
                </div>

                {directory.results.length === 0 ? (
                    <DirectoryEmptyState
                        icon={Search}
                        title="لا توجد مواقع مطابقة"
                        description="جرّب تعديل كلمات البحث أو خيارات التصفية."
                        directory={directory}
                    />
                ) : (
                    <>
                        {viewMode === 'grid' ? (
                            <DirectoryCardGrid>
                                {directory.visible.map(site => {
                                    const href = safeSiteUrl(site.url);
                                    const iconSrc = getSiteIconUrl(site);
                                    const tags = (site.tags ?? []).slice(0, 3);
                                    const projectedLink = getProjectedSourceLink(site);
                                    return (
                                        <DirectoryCard
                                            key={site.id}
                                            // Light surface from semantic tokens so dark favicons stay legible on dark themes
                                            mediaClassName="flex size-14 items-center justify-center rounded-xl bg-background dark:bg-foreground/95 sm:size-14"
                                            media={
                                                href ? (
                                                    <a
                                                        href={href}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        tabIndex={-1}
                                                        aria-hidden="true"
                                                        className="flex h-full w-full items-center justify-center"
                                                    >
                                                        {/* Decorative: the card title links to the same site and names it. */}
                                                        <img
                                                            src={iconSrc}
                                                            alt=""
                                                            width={36}
                                                            height={36}
                                                            loading="lazy"
                                                            decoding="async"
                                                            referrerPolicy="no-referrer"
                                                            className="w-9 h-9 object-contain"
                                                            onError={(e) => {
                                                                e.currentTarget.style.display = 'none';
                                                                e.currentTarget.nextElementSibling?.classList.remove('hidden');
                                                            }}
                                                        />
                                                        <Globe className="hidden w-8 h-8 text-muted-foreground dark:text-background" aria-hidden="true" />
                                                    </a>
                                                ) : (
                                                    <Globe className="w-8 h-8 text-muted-foreground dark:text-background" aria-hidden="true" />
                                                )
                                            }
                                            title={
                                                href ? (
                                                    <a
                                                        href={href}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="rounded-sm hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                                    >
                                                        {site.name}
                                                        <span className="sr-only"> (يفتح في نافذة جديدة)</span>
                                                    </a>
                                                ) : (
                                                    site.name
                                                )
                                            }
                                            badges={
                                                (site.type || tags.length > 0) && (
                                                    <div className="mt-1.5 flex flex-wrap justify-center gap-1">
                                                        {site.type && (
                                                            <Badge variant="outline" className="text-[10px] font-semibold px-2 py-0.5 bg-primary/5 text-primary border-primary/20">
                                                                {getTypeDisplayName(site.type)}
                                                            </Badge>
                                                        )}
                                                        {tags.map((tag) => (
                                                            <Badge key={tag} variant="secondary" className="text-[10px] font-normal px-1.5 py-0">
                                                                {tag}
                                                            </Badge>
                                                        ))}
                                                    </div>
                                                )
                                            }
                                            description={site.description}
                                            onSuggestEdit={projectedLink ? undefined : () => openEditSuggestion(site)}
                                            suggestLabel={`اقتراح تعديل على ${site.name}`}
                                            footer={
                                                projectedLink && (
                                                    <Link
                                                        href={projectedLink.href}
                                                        className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors rounded px-1.5 py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                                        aria-label={projectedLink.ariaLabel}
                                                    >
                                                        <span>{projectedLink.label}</span>
                                                        <ChevronLeft className="size-3 shrink-0" aria-hidden="true" />
                                                    </Link>
                                                )
                                            }
                                        />
                                    );
                                })}
                            </DirectoryCardGrid>
                        ) : (
                            <ResponsiveTable
                                items={directory.visible}
                                getKey={(site) => site.id}
                                mobileLabel="قائمة المواقع"
                                headerClassName="bg-muted"
                                renderMobileItem={(site) => {
                                    const href = safeSiteUrl(site.url);
                                    const iconSrc = getSiteIconUrl(site);
                                    const tags = site.tags ?? [];
                                    const projectedLink = getProjectedSourceLink(site);
                                    return (
                                        <>
                                            <div className="flex items-center justify-between gap-2.5">
                                                <div className="flex items-center gap-2.5 min-w-0">
                                                    <div className="w-8 h-8 rounded-lg bg-background dark:bg-foreground/95 border border-border/80 flex items-center justify-center shrink-0 p-1">
                                                        <img
                                                            src={iconSrc}
                                                            alt=""
                                                            width={20}
                                                            height={20}
                                                            loading="lazy"
                                                            decoding="async"
                                                            referrerPolicy="no-referrer"
                                                            className="w-5 h-5 object-contain"
                                                            onError={(e) => {
                                                                e.currentTarget.style.display = 'none';
                                                                e.currentTarget.nextElementSibling?.classList.remove('hidden');
                                                            }}
                                                        />
                                                        <Globe className="w-4 h-4 text-muted-foreground dark:text-background hidden" aria-hidden="true" />
                                                    </div>
                                                    <span className="text-foreground font-semibold text-sm truncate">{site.name}</span>
                                                </div>
                                                <div className="flex items-center gap-2 shrink-0">
                                                    {href && (
                                                        <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
                                                            <span>زيارة<span className="sr-only"> {site.name} (يفتح في نافذة جديدة)</span></span>
                                                            <ExternalLink size={12} aria-hidden="true" />
                                                        </a>
                                                    )}
                                                    {projectedLink ? (
                                                        <Button
                                                            variant="ghost"
                                                            size="icon"
                                                            asChild
                                                            className="size-7 text-muted-foreground hover:text-foreground"
                                                        >
                                                            <Link
                                                                href={projectedLink.href}
                                                                aria-label={projectedLink.ariaLabel}
                                                                title={projectedLink.label}
                                                            >
                                                                <ArrowUpLeft className="size-3.5" aria-hidden="true" />
                                                            </Link>
                                                        </Button>
                                                    ) : (
                                                        <Button
                                                            type="button"
                                                            variant="ghost"
                                                            size="icon"
                                                            className="size-7 text-muted-foreground hover:text-foreground"
                                                            onClick={() => openEditSuggestion(site)}
                                                            aria-label={`اقتراح تعديل على ${site.name}`}
                                                        >
                                                            <PencilLine className="size-3.5" aria-hidden="true" />
                                                        </Button>
                                                    )}
                                                </div>
                                            </div>
                                            <div className="flex items-center justify-between gap-2">
                                                <p className="text-xs text-muted-foreground truncate flex-1">{site.description}</p>
                                                {site.type && (
                                                    <Badge variant="outline" className="font-normal text-[10px] shrink-0 whitespace-nowrap">
                                                        {getTypeDisplayName(site.type)}
                                                    </Badge>
                                                )}
                                            </div>
                                            {tags.length > 0 && (
                                                <div className="flex flex-wrap gap-1 pt-0.5">
                                                    {tags.map((tag) => (
                                                        <Badge key={tag} variant="secondary" className="font-normal text-[10px]">
                                                            {tag}
                                                        </Badge>
                                                    ))}
                                                </div>
                                            )}
                                        </>
                                    );
                                }}
                                desktopHeader={
                                    <TableRow>
                                        <TableHead className="text-start font-bold">الموقع</TableHead>
                                        <TableHead className="text-start font-bold">النوع</TableHead>
                                        <TableHead className="text-start font-bold w-1/3">الوصف</TableHead>
                                        <TableHead className="text-start font-bold">الرابط</TableHead>
                                    </TableRow>
                                }
                                renderDesktopRow={(site) => {
                                    const href = safeSiteUrl(site.url);
                                    const iconSrc = getSiteIconUrl(site);
                                    const tags = site.tags ?? [];
                                    const projectedLink = getProjectedSourceLink(site);
                                    return (
                                        <TableRow key={site.id} className="hover:bg-muted/50 transition-colors">
                                            <TableCell className="font-medium">
                                                <div className="flex items-center gap-3">
                                                    <div className="w-8 h-8 rounded-lg bg-background dark:bg-foreground/95 border border-border/80 flex items-center justify-center shrink-0 p-1">
                                                        <img
                                                            src={iconSrc}
                                                            alt=""
                                                            width={20}
                                                            height={20}
                                                            loading="lazy"
                                                            decoding="async"
                                                            referrerPolicy="no-referrer"
                                                            className="w-5 h-5 object-contain"
                                                            onError={(e) => {
                                                                e.currentTarget.style.display = 'none';
                                                                e.currentTarget.nextElementSibling?.classList.remove('hidden');
                                                            }}
                                                        />
                                                        <Globe className="w-4 h-4 text-muted-foreground dark:text-background hidden" aria-hidden="true" />
                                                    </div>
                                                    <div className="min-w-0">
                                                        <span className="text-foreground font-semibold block">{site.name}</span>
                                                        {tags.length > 0 && (
                                                            <div className="flex flex-wrap gap-1 mt-1">
                                                                {tags.slice(0, 3).map((tag) => (
                                                                    <Badge key={tag} variant="secondary" className="font-normal text-[10px] px-1.5 py-0">
                                                                        {tag}
                                                                    </Badge>
                                                                ))}
                                                            </div>
                                                        )}
                                                    </div>
                                                </div>
                                            </TableCell>
                                            <TableCell>
                                                {site.type && (
                                                    <Badge variant="outline" className="font-normal text-[11px]">
                                                        {getTypeDisplayName(site.type)}
                                                    </Badge>
                                                )}
                                            </TableCell>
                                            <TableCell className="text-muted-foreground text-sm max-w-xs truncate" title={site.description}>
                                                {site.description}
                                            </TableCell>
                                            <TableCell>
                                                <div className="flex items-center gap-2">
                                                    {href ? (
                                                        <Button variant="link" asChild className="h-auto p-0 text-primary font-semibold">
                                                            <a href={href} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1">
                                                                <span className="text-xs">زيارة<span className="sr-only"> {site.name} (يفتح في نافذة جديدة)</span></span>
                                                                <ExternalLink size={12} aria-hidden="true" />
                                                            </a>
                                                        </Button>
                                                    ) : (
                                                        <span className="text-xs text-muted-foreground">-</span>
                                                    )}
                                                    {projectedLink ? (
                                                        <Button
                                                            variant="ghost"
                                                            size="icon"
                                                            asChild
                                                            className="size-7 text-muted-foreground hover:text-foreground"
                                                        >
                                                            <Link
                                                                href={projectedLink.href}
                                                                aria-label={projectedLink.ariaLabel}
                                                                title={projectedLink.label}
                                                            >
                                                                <ArrowUpLeft className="size-3.5" aria-hidden="true" />
                                                            </Link>
                                                        </Button>
                                                    ) : (
                                                        <Button
                                                            type="button"
                                                            variant="ghost"
                                                            size="icon"
                                                            className="size-7 text-muted-foreground hover:text-foreground"
                                                            onClick={() => openEditSuggestion(site)}
                                                            aria-label={`اقتراح تعديل على ${site.name}`}
                                                        >
                                                            <PencilLine className="size-3.5" aria-hidden="true" />
                                                        </Button>
                                                    )}
                                                </div>
                                            </TableCell>
                                        </TableRow>
                                    );
                                }}
                            />
                        )}

                        {directory.hasMore && <DirectoryLoadMore onClick={directory.loadMore} />}
                    </>
                )}
            </PageBody>

            <section className="bg-card py-12 px-4 border-t border-border">
                <div className="max-w-3xl mx-auto text-center">
                    <h2 className="text-3xl font-bold mb-6 text-foreground">حول المواقع السورية</h2>
                    <p className="text-muted-foreground mb-8 leading-relaxed">
                        دليل شامل للمواقع السورية في مختلف المجالات، يهدف إلى تسهيل الوصول إلى المحتوى السوري الرقمي.
                    </p>
                </div>
            </section>

            <DirectorySuggestionDialog
                module="sites"
                open={suggestOpen}
                onOpenChange={(open) => {
                    setSuggestOpen(open);
                    if (!open) setSuggestTarget(null);
                }}
                fixedTarget={suggestTarget}
                targets={suggestionTargets}
                categories={suggestionCategories}
            />
        </div>
    );
}
