import React, { Suspense, useMemo, useState } from 'react';
import { Link } from '@inertiajs/react';
import { Button } from "@/Components/ui/button";
import { Badge } from "@/Components/ui/badge";
import { Card, CardContent } from "@/Components/ui/card";
import {
    Accordion,
    AccordionContent,
    AccordionItem,
    AccordionTrigger,
} from "@/Components/ui/accordion";
import { Smartphone, Globe, HelpCircle, MessageSquarePlus, Pencil, PencilLine, Settings } from "lucide-react";
import { useCanAny, useCanModule } from '@/Lib/useCan';
import { trackEvent } from '@/Lib/analyticsConsent';
import type { GovApp, GovAppFaq } from '@/Domain/govapps/types';
import type { SuggestionTargetOption } from '@/Domain/suggestions/types';
import { DEFAULT_GOVAPP_ICON } from '@/Domain/govapps/media';
import DirectoryEmptyState from '@/Components/directory/DirectoryEmptyState';
import { DirectorySearch } from '@/Components/directory/DirectorySearch';
import { DirectoryUnderlineTabs } from '@/Components/directory/DirectoryUnderlineTabs';
import { useDirectory, type DirectoryFacet } from '@/Components/directory/useDirectory';
import { PageBody, PageHeader } from '@/Components/layout';

const DirectorySuggestionDialog = React.lazy(() => import('@/Domain/suggestions/DirectorySuggestionDialog'));
import { useAutoOpenSuggestion } from '@/Domain/suggestions/useAutoOpenSuggestion';

const PLATFORMS = [
    { value: 'android', label: 'أندرويد' },
    { value: 'apple', label: 'آيفون' },
    { value: 'official', label: 'الموقع الرسمي' },
] as const;

const appSearchText = (app: GovApp) => `${app.name} ${app.description ?? ''}`;

const PLATFORM_FACET: DirectoryFacet<GovApp> = {
    key: 'platform',
    label: 'متوفر على',
    aliases: ['المنصة'],
    selectionMode: 'multiple',
    options: PLATFORMS,
    valueOf: (app) => PLATFORMS
        .filter(({ value }) => Boolean(app.links?.[value]?.trim()))
        .map(({ value }) => value),
};

function AndroidIcon({ className }: { className?: string }) {
    return (
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" className={className} fill="currentColor" aria-hidden="true" focusable="false">
            <path d="M32 25.333H0a18.1 18.1 0 0 1 2.948-8.094a14.95 14.95 0 0 1 4.88-4.708l.547-.302l-2.693-4.547a.683.683 0 0 1 .224-.938a.673.673 0 0 1 .922.24l2.771 4.667a16.9 16.9 0 0 1 6.453-1.198c2.172-.026 4.323.38 6.333 1.198l2.76-4.667a.67.67 0 0 1 .932-.224a.676.676 0 0 1 .214.932l-2.693 4.562l.667.37a15.2 15.2 0 0 1 4.839 4.828A19.3 19.3 0 0 1 32 25.332zm-10-5.974a1.332 1.332 0 1 0 2.664.002A1.332 1.332 0 0 0 22 19.36m-14.667 0a1.332 1.332 0 1 0 2.664.002a1.332 1.332 0 0 0-2.664-.002"/>
        </svg>
    );
}

function IosIcon({ className }: { className?: string }) {
    return (
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true" focusable="false">
            <path d="M19.665 16.811a10.3 10.3 0 0 1-1.021 1.837q-.807 1.15-1.316 1.592q-.787.723-1.692.744q-.649.001-1.562-.373q-.914-.372-1.683-.371q-.805-.001-1.73.371q-.924.375-1.495.393q-.866.038-1.729-.764q-.55-.48-1.377-1.648q-.885-1.245-1.455-2.891q-.61-1.78-.611-3.447q0-1.91.826-3.292a4.86 4.86 0 0 1 1.73-1.751a4.65 4.65 0 0 1 2.34-.662q.69.001 1.81.422c1.12.421 1.227.422 1.436.422q.237 0 1.593-.498q1.279-.46 2.163-.384q2.4.192 3.6 1.895q-2.145 1.301-2.123 3.637q.02 1.82 1.317 3.023a4.3 4.3 0 0 0 1.315.863q-.159.46-.336.882M15.998 2.38q-.001 1.426-1.039 2.659c-.836.976-1.846 1.541-2.941 1.452a3 3 0 0 1-.021-.36c0-.913.396-1.889 1.103-2.688q.528-.606 1.343-1.009q.813-.397 1.536-.435q.02.192.019.381"/>
        </svg>
    );
}

interface GovAppsClientProps {
    initialData: GovApp[];
    faqs?: (GovAppFaq & { id?: string })[];
}

function AppIcon({ app, className }: {
    app: GovApp;
    className?: string;
    placeholderClassName?: string;
}) {
    const iconUrl = app.icon || DEFAULT_GOVAPP_ICON;

    return (
        <img
            src={iconUrl}
            // Decorative: the card title links to the same page and names it.
            alt=""
            loading="lazy"
            decoding="async"
            className={className}
            onError={(e) => {
                (e.target as HTMLImageElement).src = DEFAULT_GOVAPP_ICON;
            }}
        />
    );
}

function DescriptionText({ description }: { description: string }) {
    const [expanded, setExpanded] = React.useState(false);

    return (
        <button
            type="button"
            aria-expanded={expanded}
            onClick={(e) => {
                e.stopPropagation();
                setExpanded((prev) => !prev);
            }}
            className="mb-3 block w-full rounded-sm text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            title={expanded ? 'قلّص النص' : 'أظهر النص كاملاً'}
        >
            <span
                className={`text-xs text-muted-foreground leading-relaxed cursor-pointer select-none transition-all ${
                    expanded ? 'line-clamp-none font-medium text-foreground/90' : 'line-clamp-2 hover:text-foreground/80'
                }`}
            >
                {description}
            </span>
        </button>
    );
}

export default function GovAppsClient({ initialData, faqs = [] }: GovAppsClientProps) {
    const directory = useDirectory<GovApp>({
        items: initialData,
        searchText: appSearchText,
        facets: [PLATFORM_FACET],
    });
    const canModule = useCanModule();
    const canAny = useCanAny();
    // Gated per action, matching the route each link opens:
    //   panel link  -> govapps_admin:any
    //   edit pencil -> govapps.edit (the save it leads to)
    const canOpenPanel = canModule('govapps');
    const canEditEntries = canAny('govapps.edit');

    const [suggestionOpen, setSuggestionOpen] = useState(false);
    const [suggestionTarget, setSuggestionTarget] = useState<SuggestionTargetOption | null>(null);

    const suggestionTargets = useMemo<SuggestionTargetOption[]>(
        () =>
            initialData.map((app) => ({
                id: app.id,
                label: app.name_ar || app.name,
                subtitle: app.name_ar && app.name_ar !== app.name ? app.name : app.description ?? null,
            })),
        [initialData],
    );

    useAutoOpenSuggestion((targetId) => {
        setSuggestionTarget(targetId ? suggestionTargets.find((t) => t.id === targetId) ?? null : null);
        setSuggestionOpen(true);
    });

    const openAddSuggestion = () => {
        setSuggestionTarget(null);
        setSuggestionOpen(true);
    };

    const openEditSuggestion = (app: GovApp) => {
        setSuggestionTarget({
            id: app.id,
            label: app.name_ar || app.name,
            subtitle: app.name_ar && app.name_ar !== app.name ? app.name : app.description ?? null,
        });
        setSuggestionOpen(true);
    };

    return (
        <div className="min-h-screen bg-background" dir="rtl">
            <PageHeader
                title="التطبيقات الحكومية"
                description="دليل التطبيقات والخدمات الحكومية الإلكترونية الرسمية على أندرويد وآيفون والويب."
                actions={
                    <>
                        {canOpenPanel && (
                            <Button asChild variant="ghost" size="sm" className="h-9">
                                <a href="/admin/govapps">
                                    <Settings className="h-4 w-4" aria-hidden="true" />
                                    <span>إدارة التطبيقات</span>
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
                            <span>اقتراح تطبيق</span>
                        </Button>
                    </>
                }
            />

            <PageBody>
                {initialData.length > 0 && (
                    <DirectoryUnderlineTabs
                        className="mb-5"
                        label="متوفر على"
                        allLabel="الكل"
                        allCount={initialData.length}
                        options={PLATFORMS}
                        value={directory.filters.platform ?? []}
                        onChange={(next) => directory.setFilters({ ...directory.filters, platform: next })}
                        trailing={
                            <DirectorySearch
                                value={directory.query}
                                onChange={directory.setQuery}
                                placeholder="ابحث في التطبيقات..."
                                ariaLabel="ابحث في التطبيقات الحكومية"
                            />
                        }
                    />
                )}
                {directory.results.length === 0 ? (
                    <DirectoryEmptyState
                        icon={Smartphone}
                        title={initialData.length === 0 ? 'لا توجد تطبيقات متاحة حالياً' : 'لا توجد تطبيقات تطابق البحث والتصفية'}
                        directory={directory}
                        className="rounded-xl border-border bg-muted/30 shadow-none"
                    />
                ) : (
                    <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3.5 sm:gap-4">
                        {directory.results.map((app) => (
                            <Card
                                key={app.id}
                                className="group relative overflow-hidden rounded-2xl border border-border/60 bg-card/90 shadow-xs hover:border-primary/40 hover:shadow-sm transition-all duration-200 flex flex-col justify-between"
                            >
                                <div className="relative aspect-square w-full overflow-hidden bg-muted/40">
                                    {canEditEntries && (
                                        <a
                                            href={`/admin/govapps?edit=${app.id}`}
                                            className="absolute top-2 start-2 z-10 p-1.5 rounded-lg bg-background/90 hover:bg-primary hover:text-primary-foreground text-foreground backdrop-blur-md border border-border/70 shadow-md transition-all duration-200 opacity-90 hover:opacity-100 hover:scale-110 flex items-center gap-1 text-xs font-bold"
                                            title="تعديل التطبيق في لوحة التحكم"
                                            aria-label={`تعديل ${app.name} في لوحة التحكم`}
                                        >
                                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                            <span className="hidden sm:inline">تعديل</span>
                                        </a>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() => openEditSuggestion(app)}
                                        aria-label={`اقتراح تعديل — ${app.name_ar || app.name}`}
                                        title="اقتراح تعديل"
                                        className="absolute top-2 end-2 z-10 inline-flex h-8 w-8 items-center justify-center rounded-lg bg-background/85 text-muted-foreground backdrop-blur-md border border-border/60 shadow-xs transition-all duration-200 opacity-80 hover:opacity-100 hover:bg-background hover:text-primary focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                    >
                                        <PencilLine className="h-3.5 w-3.5" aria-hidden="true" />
                                    </button>
                                    <Link href={`/govapps/${app.id}`} tabIndex={-1} aria-hidden="true" className="block w-full h-full">
                                        <AppIcon
                                            app={app}
                                            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                                            placeholderClassName="h-10 w-10 text-muted-foreground/30"
                                        />
                                    </Link>
                                </div>

                                <CardContent className="p-3.5 text-center flex-1 flex flex-col justify-between">
                                    <div>
                                        <h2 className="font-bold text-sm sm:text-base text-foreground mb-1.5 leading-snug line-clamp-2 group-hover:text-primary transition-colors">
                                            <Link href={`/govapps/${app.id}`} className="hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm">
                                                {app.name}
                                            </Link>
                                        </h2>
                                        {app.description && (
                                            <DescriptionText description={app.description} />
                                        )}
                                    </div>

                                    {app.links && (app.links.android?.trim() || app.links.apple?.trim() || app.links.official?.trim()) ? (
                                        <div className="flex flex-wrap justify-center gap-1.5 pt-1">
                                            {app.links.android && app.links.android.trim() ? (
                                                <a
                                                    href={app.links.android}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    onClick={() => trackEvent('govapp_store_click', { slug: app.id, platform: 'android' })}
                                                    className="p-1.5 rounded-lg border border-border/50 bg-muted/50 text-muted-foreground transition-all duration-200 hover:scale-105 hover:text-success shadow-2xs"
                                                    title="تحميل لأندرويد"
                                                    aria-label={`تحميل ${app.name} لأندرويد`}
                                                >
                                                    <AndroidIcon className="h-4 w-4" />
                                                </a>
                                            ) : null}
                                            {app.links.apple && app.links.apple.trim() ? (
                                                <a
                                                    href={app.links.apple}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    onClick={() => trackEvent('govapp_store_click', { slug: app.id, platform: 'apple' })}
                                                    className="p-1.5 rounded-lg border border-border/50 bg-muted/50 text-muted-foreground transition-all duration-200 hover:scale-105 hover:text-foreground shadow-2xs"
                                                    title="تحميل لآيفون"
                                                    aria-label={`تحميل ${app.name} لآيفون`}
                                                >
                                                    <IosIcon className="h-4 w-4" />
                                                </a>
                                            ) : null}
                                            {app.links.official && app.links.official.trim() ? (
                                                <a
                                                    href={app.links.official}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    onClick={() => trackEvent('govapp_store_click', { slug: app.id, platform: 'official' })}
                                                    className="p-1.5 rounded-lg border border-border/50 bg-muted/50 text-muted-foreground transition-all duration-200 hover:scale-105 hover:text-primary shadow-2xs"
                                                    title="الموقع الرسمي"
                                                    aria-label={`الموقع الرسمي لـ ${app.name}`}
                                                >
                                                    <Globe className="h-4 w-4" aria-hidden="true" />
                                                </a>
                                            ) : null}
                                        </div>
                                    ) : null}
                                </CardContent>
                            </Card>
                        ))}
                    </div>
                )}

                {faqs.length > 0 && (
                    <section aria-labelledby="govapps-faq-heading" className="mt-10 space-y-4">
                        <div className="flex items-center gap-2">
                            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                                <HelpCircle className="h-4 w-4" aria-hidden="true" />
                            </span>
                            <h2 id="govapps-faq-heading" className="text-xl sm:text-2xl font-bold text-foreground">
                                الأسئلة الشائعة حول التطبيقات الحكومية السورية
                            </h2>
                        </div>

                        <Accordion type="single" defaultValue={faqs[0]?.id ?? 'faq-0'}>
                            {faqs.map((item, idx) => (
                                <AccordionItem key={item.id ?? `faq-${idx}`} value={item.id ?? `faq-${idx}`}>
                                    <AccordionTrigger className="text-sm sm:text-base">
                                        <span>{item.q}</span>
                                    </AccordionTrigger>
                                    <AccordionContent className="text-xs sm:text-sm leading-relaxed text-muted-foreground">
                                        <p className="text-foreground/90">{item.a}</p>
                                    </AccordionContent>
                                </AccordionItem>
                            ))}
                        </Accordion>
                    </section>
                )}
            </PageBody>

            {suggestionOpen && (
                <Suspense fallback={null}>
                    <DirectorySuggestionDialog
                        module="govapps"
                        open={suggestionOpen}
                        onOpenChange={setSuggestionOpen}
                        defaultKind={suggestionTarget ? 'edit' : 'add'}
                        fixedTarget={suggestionTarget}
                        targets={suggestionTargets}
                    />
                </Suspense>
            )}
        </div>
    );
}
