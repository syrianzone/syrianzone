import React, { useState, useMemo, useEffect } from 'react';
import { Link } from '@inertiajs/react';
import { ChevronLeft, Globe, Landmark, MessageSquarePlus, Pencil, PencilLine, Send, Settings } from 'lucide-react';
import { Twitter } from '@/Components/ui/icons';
import { Button } from "@/Components/ui/button";
import { Card, CardContent } from "@/Components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/Components/ui/table";
import { Badge } from "@/Components/ui/badge";
import MainLayout from '@/Layouts/MainLayout';
import { useCanAny, useCanModule } from '@/Lib/useCan';
import { formatEntityImage } from '@/Lib/entityImage';
import { socialPlatformLabel, socialVisual } from '@/Domain/syofficial/social';
import type { OfficialCategory, OfficialEntity } from '@/Domain/syofficial/types';
import type { SuggestionCategoryOption, SuggestionTargetOption } from '@/Domain/suggestions/types';
import DirectoryEmptyState from '@/Components/directory/DirectoryEmptyState';
import { DirectoryFacetFilter } from '@/Components/directory/DirectoryFacetFilter';
import { ResponsiveTable } from '@/Components/directory/ResponsiveTable';
import DirectoryResultCount from '@/Components/directory/DirectoryResultCount';
import { DirectorySearch } from '@/Components/directory/DirectorySearch';
const DirectorySuggestionDialog = React.lazy(() => import('@/Domain/suggestions/DirectorySuggestionDialog'));
import { useAutoOpenSuggestion } from '@/Domain/suggestions/useAutoOpenSuggestion';
import DirectoryViewToggle, { type DirectoryView } from '@/Components/directory/DirectoryViewToggle';
import { ProgressiveListFooter } from '@/Components/directory/ProgressiveListFooter';
import { useDirectory, type DirectoryFacet } from '@/Components/directory/useDirectory';
import { useProgressiveList } from '@/Lib/useProgressiveList';
import { PageBody, PageHeader } from '@/Components/layout';

type SyOfficialEntity = OfficialEntity & {
    ministry_slug?: string | null;
};

interface SyOfficialClientProps {
    initialData: SyOfficialEntity[];
    categories?: OfficialCategory[];
}

type Language = 'ar' | 'en' | 'tr' | 'ku';

/** BCP 47 tag and direction for each interface language (Kurmanji is Latin-script, LTR). */
const LANGUAGE_META: Record<Language, { lang: string; dir: 'rtl' | 'ltr'; name: string }> = {
    ar: { lang: 'ar', dir: 'rtl', name: 'العربية' },
    en: { lang: 'en', dir: 'ltr', name: 'English' },
    tr: { lang: 'tr', dir: 'ltr', name: 'Türkçe' },
    ku: { lang: 'ku', dir: 'ltr', name: 'Kurdî' },
};

const TRANSLATIONS = {
    ar: {
        title: 'روابط الحسابات الرسمية السورية',
        description: 'دليل وسائل التواصل الاجتماعي للجهات السورية الرسمية، اختر الجهة للوصول إلى صفحاتها الرسمية.',
        searchPlaceholder: 'ابحث في الحسابات الرسمية بالاسم أو الوصف…',
        noResults: 'لا توجد حسابات رسمية مطابقة',
        noResultsDesc: 'جرّب تعديل كلمات البحث أو خيارات التصفية.',
        loading: 'جارٍ تحميل الحسابات الرسمية…',
        view: 'عرض',
        table: 'جدول',
        grid: 'شبكة',
        tableName: 'الجهة أو المؤسسة',
        tableCategory: 'التصنيف',
        tableDesc: 'الوصف',
        tableSocial: 'الحسابات الرسمية',
        indexHeading: 'فهرس الجهات والحسابات الرسمية',
    },
    en: {
        title: 'Official Syrian Social Links',
        description: 'Directory of official social media accounts for Syrian government entities and public figures',
        searchPlaceholder: 'Search official accounts by name or description...',
        noResults: 'No official accounts found',
        noResultsDesc: 'Try adjusting your search terms or filters.',
        loading: 'Loading official accounts...',
        view: 'View',
        table: 'Table',
        grid: 'Grid',
        tableName: 'Entity / Institution',
        tableCategory: 'Category',
        tableDesc: 'Description',
        tableSocial: 'Official Accounts',
        indexHeading: 'Index of Official Entities & Accounts',
    },
    tr: {
        title: 'Resmi Suriye Sosyal Medya Bağlantıları',
        description: 'Suriye devlet kurumları ve kamu figürleri için resmi sosyal medya hesapları rehberi',
        searchPlaceholder: 'İsim veya açıklamaya göre resmi hesapları arayın...',
        noResults: 'Resmi hesap bulunamadı',
        noResultsDesc: 'Arama terimlerinizi veya filtrelerinizi değiştirmeyi deneyin.',
        loading: 'Resmi hesaplar yükleniyor...',
        view: 'Görünüm',
        table: 'Tablo',
        grid: 'Izgara',
        tableName: 'Kurum / Kuruluş',
        tableCategory: 'Kategori',
        tableDesc: 'Açıklama',
        tableSocial: 'Resmi Hesaplar',
        indexHeading: 'Resmi Kurumlar ve Hesaplar Dizini',
    },
    ku: {
        title: 'Girêdanên Fermî yên Sûriyê',
        description: 'Rêberê hesabên medyaya civakî ji bo saziyên fermî û kesayetên giştî yên Sûrî',
        searchPlaceholder: 'Li hesabên fermî li gorî nav an ravekirinê bigerin...',
        noResults: 'Tu hesabên fermî nehatin dîtin',
        noResultsDesc: 'Meylên lêgerînê an fîlterên xwe biguherînin.',
        loading: 'Hesabên fermî têne barkirin...',
        view: 'Dîtin',
        table: 'Jadwal',
        grid: 'Tor',
        tableName: 'Sazî / Dezgeh',
        tableCategory: 'Kategorî',
        tableDesc: 'Ravekirin',
        tableSocial: 'Hesabên Fermî',
        indexHeading: 'Fihrista Sazî û Hesabên Fermî',
    }
};

const entitySearchText = (item: OfficialEntity) => [item.name, item.name_ar, item.description, item.description_ar]
    .filter((value): value is string => Boolean(value))
    .join(' ');

const nonEmptySocials = (entity: OfficialEntity) => Object.entries(entity.socials ?? {})
    .filter(([, url]) => url && typeof url === 'string' && url.trim().length > 0);

export default function SyOfficialIndex({ initialData = [], categories = [] }: SyOfficialClientProps) {
    const [language, setLanguage] = useState<Language>('ar');
    const [viewMode, setViewMode] = useState<DirectoryView>('grid');

    const categoryList = useMemo(() => {
        const dynamicCats = categories.map(c => ({
            key: c.id,
            label_ar: c.label_ar,
            label_en: c.label_en,
        }));
        return [{ key: 'all', label_ar: 'الكل', label_en: 'All' }, ...dynamicCats];
    }, [categories]);

    const facets = useMemo<DirectoryFacet<SyOfficialEntity>[]>(() => [{
        key: 'category',
        label: 'التصنيف',
        options: categoryList
            .filter(cat => cat.key !== 'all')
            .map(cat => ({ value: cat.key, label: language === 'ar' ? cat.label_ar : cat.label_en })),
        valueOf: (item) => item.category,
    }], [categoryList, language]);

    const directory = useDirectory<SyOfficialEntity>({
        items: initialData,
        searchText: entitySearchText,
        facets,
    });

    // A shared link carries `?q=`, which arrives after hydration.
    const applyInitialQuery = directory.setQuery;
    useEffect(() => {
        const q = new URLSearchParams(window.location.search).get('q');
        if (q) applyInitialQuery(q);
    }, [applyInitialQuery]);

    const currentCategory = directory.filters.category?.[0] ?? 'all';
    const filteredData = directory.results;

    const canModule = useCanModule();
    const canAny = useCanAny();
    // Gated per action, matching the route each link opens:
    //   panel link   -> syofficial_admin:any
    //   edit pencil  -> syofficial.edit (the save it leads to)
    const canOpenPanel = canModule('syofficial');
    const canEditEntries = canAny('syofficial.edit');

    const orderedFiltered = useMemo(() => {
        if (currentCategory !== 'all') return filteredData;
        const result: SyOfficialEntity[] = [];
        categoryList.forEach(cat => {
            if (cat.key !== 'all') {
                result.push(...filteredData.filter(item => item.category === cat.key));
            }
        });
        return result;
    }, [filteredData, currentCategory, categoryList]);

    const progressive = useProgressiveList(orderedFiltered, {
        initial: 28,
        step: 35,
        resetKey: `${directory.query}|${currentCategory}|${viewMode}`,
    });

    const groupedData = useMemo(() => {
        if (currentCategory !== 'all') {
            return { [currentCategory]: progressive.visibleItems };
        }

        const groups: { [key: string]: SyOfficialEntity[] } = {};
        categoryList.forEach(cat => {
            if (cat.key !== 'all') {
                groups[cat.key] = progressive.visibleItems.filter(item => item.category === cat.key);
            }
        });

        Object.keys(groups).forEach(key => {
            if (groups[key].length === 0) delete groups[key];
        });

        return groups;
    }, [progressive.visibleItems, currentCategory, categoryList]);

    const t = TRANSLATIONS[language];
    const ui = LANGUAGE_META[language];
    // Entity names and descriptions exist only in Arabic and English.
    const contentLang = language === 'ar' ? undefined : 'en';
    const contentDir = language === 'ar' ? undefined : 'ltr';
    // Icon-only links: name the platform and the entity, in the page's language.
    const socialLinkLabel = (plat: string, item: OfficialEntity) =>
        language === 'ar'
            ? `${socialPlatformLabel(plat, 'ar')} — ${item.name_ar || item.name}`
            : `${socialPlatformLabel(plat, 'en')} — ${item.name}`;

    const getCategoryLabel = (key: string) => {
        const cat = categoryList.find(c => c.key === key);
        return cat ? (language === 'ar' ? cat.label_ar : cat.label_en) : key;
    };

    const [suggestionOpen, setSuggestionOpen] = useState(false);
    const [suggestionTarget, setSuggestionTarget] = useState<SuggestionTargetOption | null>(null);

    const suggestionTargets = useMemo<SuggestionTargetOption[]>(
        () =>
            initialData.map((item) => ({
                id: item.id,
                label: item.name_ar || item.name,
                subtitle: item.name && item.name !== item.name_ar ? item.name : null,
            })),
        [initialData],
    );

    useAutoOpenSuggestion((targetId) => {
        setSuggestionTarget(targetId ? suggestionTargets.find((t) => t.id === targetId) ?? null : null);
        setSuggestionOpen(true);
    });

    const suggestionCategories = useMemo<SuggestionCategoryOption[]>(
        () => categories.map((cat) => ({ id: cat.id, label: cat.label_ar })),
        [categories],
    );

    const openAddSuggestion = () => {
        setSuggestionTarget(null);
        setSuggestionOpen(true);
    };

    const openEditSuggestion = (item: OfficialEntity) => {
        setSuggestionTarget({
            id: item.id,
            label: item.name_ar || item.name,
            subtitle: item.name && item.name !== item.name_ar ? item.name : getCategoryLabel(item.category),
        });
        setSuggestionOpen(true);
    };

    return (
        <MainLayout>
            <PageHeader
                title={<span lang={ui.lang} dir={ui.dir}>{t.title}</span>}
                description={<span lang={ui.lang} dir={ui.dir}>{t.description}</span>}
                divider
                actions={
                    <>
                        {canOpenPanel && (
                            <Button asChild variant="ghost" size="sm" className="h-9">
                                <a
                                    href="/admin/syofficial"
                                    title="إدارة وإضافة وتعديل الحسابات الرسمية"
                                    aria-label="لوحة التحكم: إدارة الحسابات الرسمية"
                                >
                                    <Settings className="h-4 w-4" aria-hidden="true" />
                                    <span>إدارة الدليل</span>
                                </a>
                            </Button>
                        )}
                        <Button type="button" variant="outline" size="sm" className="h-9 bg-card shadow-none" onClick={openAddSuggestion}>
                            <MessageSquarePlus className="h-4 w-4" aria-hidden="true" />
                            <span>اقتراح تعديل</span>
                        </Button>
                    </>
                }
            />

            <PageBody className="pt-6">
                <div className="mb-4 flex flex-col gap-2.5 lg:flex-row lg:items-center">
                    <DirectorySearch
                        className="lg:max-w-xs"
                        value={directory.query}
                        onChange={directory.setQuery}
                        placeholder={t.searchPlaceholder}
                        ariaLabel={t.searchPlaceholder}
                    />
                    <div className="flex flex-wrap items-center gap-2 lg:flex-1">
                        <DirectoryFacetFilter
                            label={language === 'ar' ? 'التصنيف' : 'Category'}
                            options={facets[0].options}
                            value={directory.filters.category ?? []}
                            onChange={(next) => directory.setFilters({ ...directory.filters, category: next })}
                        />

                        <div
                            className="inline-flex h-9 items-center rounded-lg border border-border bg-muted/70 p-0.5"
                            role="group"
                            aria-label="لغة العرض"
                        >
                            {(['ar', 'en', 'tr', 'ku'] as Language[]).map(lang => (
                                <button
                                    key={lang}
                                    type="button"
                                    aria-pressed={language === lang}
                                    lang={LANGUAGE_META[lang].lang}
                                    title={LANGUAGE_META[lang].name}
                                    onClick={() => setLanguage(lang)}
                                    className={`inline-flex h-7 items-center rounded-md px-2 text-xs font-semibold uppercase transition-colors ${
                                        language === lang
                                            ? 'bg-card text-foreground'
                                            : 'text-muted-foreground hover:text-foreground'
                                    }`}
                                >
                                    {lang}
                                </button>
                            ))}
                        </div>

                        <div className="flex items-center gap-2 lg:ms-auto">
                            <Button asChild variant="ghost" size="sm" className="h-9 px-2.5 text-xs text-muted-foreground">
                                <a href="https://x.com/i/lists/1906101934660174006" target="_blank" rel="noopener noreferrer" aria-label="قائمة الحسابات الرسمية على منصة إكس (يفتح في نافذة جديدة)">
                                    <Twitter className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span className="hidden sm:inline">قائمة X</span>
                                </a>
                            </Button>
                            <Button asChild variant="ghost" size="sm" className="h-9 px-2.5 text-xs text-muted-foreground">
                                <a href="https://t.me/addlist/fKrhEy2yNeEwODQ0" target="_blank" rel="noopener noreferrer" aria-label="قائمة القنوات الرسمية على تلغرام (يفتح في نافذة جديدة)">
                                    <Send className="h-3.5 w-3.5" aria-hidden="true" />
                                    <span className="hidden sm:inline">تلغرام</span>
                                </a>
                            </Button>
                        </div>
                    </div>
                </div>
                {/* Prominent link to the dedicated Syrian Ministries & Government Timeline hub */}
                <div className="mb-8 rounded-2xl border border-primary/25 bg-primary/5 p-5 sm:p-6">
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex items-start gap-3">
                            <span
                                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"
                                aria-hidden="true"
                            >
                                <Landmark className="h-5 w-5" />
                            </span>
                            <div className="space-y-1">
                                <h2 className="text-base font-bold text-foreground sm:text-lg">
                                    وزارات سوريا والخط الزمني للحكومة
                                </h2>
                                <p className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
                                    تصفّح التشكيل الوزاري الحالي، تسلسل الوزراء عبر أربع مراحل حكومية (2024–2026)، مسارات الدمج والفصل، وملف كل وزارة وحساباتها الرسمية.
                                </p>
                            </div>
                        </div>
                        <Button asChild size="sm" className="min-h-10 shrink-0 gap-1.5 self-start sm:self-center">
                            <Link href="/ministries">
                                <span>استعراض وزارات سوريا</span>
                                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                            </Link>
                        </Button>
                    </div>
                </div>

                <div className="flex flex-col sm:flex-row justify-between items-center mb-6 gap-4">
                    <DirectoryResultCount>
                        {filteredData.length > 0 ? (
                            language === 'ar' ? `عرض ${filteredData.length} حساب رسمي` : `Showing ${filteredData.length} official accounts`
                        ) : t.noResults}
                    </DirectoryResultCount>

                    <div className="flex items-center gap-2">
                        <DirectoryViewToggle value={viewMode} onChange={setViewMode} className="rounded-xl bg-muted" />
                    </div>
                </div>

                {filteredData.length === 0 ? (
                    <DirectoryEmptyState
                        icon={Globe}
                        title={t.noResults}
                        description={t.noResultsDesc}
                        directory={directory}
                        className="border-border py-16"
                    />
                ) : (
                    <>
                        {viewMode === 'grid' ? (
                            <div className="space-y-12">
                                {Object.entries(groupedData).map(([catKey, items]) => (
                                    <div key={catKey}>
                                        <div className="mb-6 flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2">
                                            <h2 className="text-2xl font-bold text-foreground">
                                                {getCategoryLabel(catKey)}
                                            </h2>
                                            {catKey === 'ministries' && (
                                                <Link
                                                    href="/ministries"
                                                    className="inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-primary hover:underline"
                                                >
                                                    <span>دليل وزارات سوريا والخط الزمني للوزراء</span>
                                                    <ChevronLeft className="h-4 w-4" aria-hidden="true" />
                                                </Link>
                                            )}
                                        </div>
                                        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-3.5 sm:gap-4">
                                            {items.map(item => (
                                                <Card
                                                    key={item.id}
                                                    className="group relative overflow-hidden rounded-2xl border border-border/60 bg-card/90 shadow-xs hover:border-primary/40 hover:shadow-sm transition-all duration-200 flex flex-col justify-between"
                                                >
                                                    <div className="relative aspect-square w-full overflow-hidden bg-muted/40">
                                                        {canEditEntries && (
                                                            <a
                                                                href={`/admin/syofficial?edit=${item.id}`}
                                                                className="absolute top-2 start-2 z-10 p-1.5 rounded-lg bg-background/90 hover:bg-primary hover:text-primary-foreground text-foreground backdrop-blur-md border border-border/70 shadow-md transition-all duration-200 opacity-90 hover:opacity-100 hover:scale-110 flex items-center gap-1 text-xs font-bold"
                                                                title="تعديل هذا الكرت في لوحة التحكم"
                                                                aria-label={`تعديل ${item.name_ar || item.name} في لوحة التحكم`}
                                                            >
                                                                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                                                <span className="hidden sm:inline">تعديل</span>
                                                            </a>
                                                        )}
                                                        <button
                                                            type="button"
                                                            onClick={() => openEditSuggestion(item)}
                                                            aria-label={`اقتراح تعديل — ${item.name_ar || item.name}`}
                                                            title="اقتراح تعديل"
                                                            className="absolute top-2 end-2 z-10 inline-flex h-8 w-8 items-center justify-center rounded-lg bg-background/85 text-muted-foreground backdrop-blur-md border border-border/60 shadow-xs transition-all duration-200 opacity-80 hover:opacity-100 hover:bg-background hover:text-primary focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                                        >
                                                            <PencilLine className="h-3.5 w-3.5" aria-hidden="true" />
                                                        </button>
                                                        <img
                                                            src={formatEntityImage(item.image)}
                                                            alt=""
                                                            loading="lazy"
                                                            decoding="async"
                                                            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                                                            onError={(e) => {
                                                                (e.target as HTMLImageElement).src = '/placeholder-user.jpg';
                                                            }}
                                                        />
                                                    </div>

                                                    <CardContent className="p-3.5 text-center flex-1 flex flex-col justify-between">
                                                        <div>
                                                            <h3 lang={contentLang} dir={contentDir} className="font-bold text-sm sm:text-base text-foreground mb-1.5 leading-snug line-clamp-2 group-hover:text-primary transition-colors">
                                                                {item.ministry_slug ? (
                                                                    <Link
                                                                        href={`/ministries/${item.ministry_slug}`}
                                                                        className="rounded-xs underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                                                    >
                                                                        {language === 'ar' ? item.name_ar : item.name}
                                                                    </Link>
                                                                ) : (
                                                                    language === 'ar' ? item.name_ar : item.name
                                                                )}
                                                            </h3>
                                                            {(item.description || item.description_ar) && (
                                                                <p lang={contentLang} dir={contentDir} className="text-xs text-muted-foreground leading-relaxed line-clamp-2 mb-3">
                                                                    {language === 'ar' ? (item.description_ar || item.description) : item.description}
                                                                </p>
                                                            )}
                                                        </div>

                                                        <div className="space-y-2 pt-1">
                                                            {nonEmptySocials(item).length > 0 && (
                                                                <div className="flex flex-wrap justify-center gap-1.5">
                                                                    {nonEmptySocials(item).map(([plat, url]) => {
                                                                        const visual = socialVisual(plat);
                                                                        return (
                                                                            <a
                                                                                key={plat}
                                                                                href={url}
                                                                                target="_blank"
                                                                                rel="noopener noreferrer"
                                                                                className={`p-1.5 rounded-lg bg-muted/50 text-muted-foreground transition-all duration-200 hover:scale-105 hover:bg-muted ${visual.hoverClass}`}
                                                                                title={socialPlatformLabel(plat, language === 'ar' ? 'ar' : 'en')}
                                                                                aria-label={socialLinkLabel(plat, item)}
                                                                            >
                                                                                <visual.Icon className={`w-4 h-4 ${visual.iconClass}`} aria-hidden="true" />
                                                                            </a>
                                                                        );
                                                                    })}
                                                                </div>
                                                            )}
                                                            {item.ministry_slug && (
                                                                <Link
                                                                    href={`/ministries/${item.ministry_slug}`}
                                                                    aria-label={language === 'ar' ? `ملف ${item.name_ar || item.name}` : `Profile — ${item.name}`}
                                                                    className="inline-flex items-center justify-center gap-0.5 rounded-xs text-xs font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                                                >
                                                                    <span>{language === 'ar' ? 'ملف الجهة' : 'Ministry profile'}</span>
                                                                    <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                                                                </Link>
                                                            )}
                                                        </div>
                                                    </CardContent>
                                                </Card>
                                            ))}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <ResponsiveTable
                                items={progressive.visibleItems}
                                getKey={(item) => item.id}
                                mobileLabel={t.tableName}
                                renderMobileItem={(item) => (
                                    <>
                                        <div className="flex items-start justify-between gap-2.5">
                                            <div className="flex items-center gap-2.5 min-w-0">
                                                <div className="w-9 h-9 rounded-lg overflow-hidden bg-muted shrink-0 ring-1 ring-border/50">
                                                    <img
                                                        src={formatEntityImage(item.image)}
                                                        alt=""
                                                        loading="lazy"
                                                        decoding="async"
                                                        className="w-full h-full object-cover"
                                                        onError={(e) => {
                                                            (e.target as HTMLImageElement).src = '/placeholder-user.jpg';
                                                        }}
                                                    />
                                                </div>
                                                <div className="min-w-0">
                                                    {item.ministry_slug ? (
                                                        <Link
                                                            href={`/ministries/${item.ministry_slug}`}
                                                            lang={contentLang}
                                                            dir={contentDir}
                                                            className="block rounded-xs text-foreground font-semibold text-sm leading-snug underline-offset-4 hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                                        >
                                                            {language === 'ar' ? item.name_ar : item.name}
                                                        </Link>
                                                    ) : (
                                                        <span lang={contentLang} dir={contentDir} className="block text-foreground font-semibold text-sm leading-snug">
                                                            {language === 'ar' ? item.name_ar : item.name}
                                                        </span>
                                                    )}
                                                    <span className="block text-[11px] text-muted-foreground mt-0.5 truncate">
                                                        {getCategoryLabel(item.category)}
                                                    </span>
                                                </div>
                                            </div>
                                        </div>

                                        <div className="flex items-center justify-between gap-2">
                                            <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                                                {nonEmptySocials(item).map(([plat, url]) => {
                                                    const visual = socialVisual(plat);
                                                    return (
                                                        <a
                                                            key={plat}
                                                            href={url}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className={`p-1.5 rounded-lg border border-border/50 bg-muted/40 text-muted-foreground transition-colors ${visual.hoverClass}`}
                                                            title={socialPlatformLabel(plat, language === 'ar' ? 'ar' : 'en')}
                                                            aria-label={socialLinkLabel(plat, item)}
                                                        >
                                                            <visual.Icon className={`w-3.5 h-3.5 ${visual.iconClass}`} aria-hidden="true" />
                                                        </a>
                                                    );
                                                })}
                                            </div>
                                            <div className="flex items-center gap-1 shrink-0">
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="icon"
                                                    onClick={() => openEditSuggestion(item)}
                                                    aria-label={`اقتراح تعديل — ${item.name_ar || item.name}`}
                                                    title="اقتراح تعديل"
                                                    className="h-8 w-8 text-muted-foreground hover:text-primary"
                                                >
                                                    <PencilLine className="h-4 w-4" aria-hidden="true" />
                                                </Button>
                                                {canEditEntries && (
                                                    <a
                                                        href={`/admin/syofficial?edit=${item.id}`}
                                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-secondary text-secondary-foreground hover:bg-primary hover:text-primary-foreground text-xs font-semibold transition-colors"
                                                    >
                                                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                                        تعديل
                                                    </a>
                                                )}
                                            </div>
                                        </div>
                                    </>
                                )}
                                desktopHeader={
                                    <TableRow lang={ui.lang} className="border-border/60">
                                        <TableHead className="text-start font-bold">{t.tableName}</TableHead>
                                        <TableHead className="text-start font-bold">{t.tableCategory}</TableHead>
                                        <TableHead className="text-start font-bold">{t.tableDesc}</TableHead>
                                        <TableHead className="text-start font-bold">{t.tableSocial}</TableHead>
                                        <TableHead className="text-end font-bold">{language === 'ar' ? 'إجراءات' : 'Actions'}</TableHead>
                                    </TableRow>
                                }
                                renderDesktopRow={(item) => (
                                    <TableRow key={item.id} className="hover:bg-muted/40 transition-colors border-border/40">
                                        <TableCell className="font-medium">
                                            <div className="flex items-center gap-3">
                                                <div className="w-10 h-10 rounded-xl overflow-hidden bg-muted flex-shrink-0 ring-1 ring-border/50 shadow-2xs">
                                                    <img
                                                        src={formatEntityImage(item.image)}
                                                        alt=""
                                                        loading="lazy"
                                                        decoding="async"
                                                        className="w-full h-full object-cover"
                                                        onError={(e) => {
                                                            (e.target as HTMLImageElement).src = '/placeholder-user.jpg';
                                                        }}
                                                    />
                                                </div>
                                                {item.ministry_slug ? (
                                                    <Link
                                                        href={`/ministries/${item.ministry_slug}`}
                                                        lang={contentLang}
                                                        dir={contentDir}
                                                        className="rounded-xs text-foreground font-semibold text-sm underline-offset-4 hover:text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                                    >
                                                        {language === 'ar' ? item.name_ar : item.name}
                                                    </Link>
                                                ) : (
                                                    <span lang={contentLang} dir={contentDir} className="text-foreground font-semibold text-sm">{language === 'ar' ? item.name_ar : item.name}</span>
                                                )}
                                            </div>
                                        </TableCell>
                                        <TableCell>
                                            <Badge variant="secondary" className="font-normal bg-accent/80 text-accent-foreground border-border/40 rounded-lg">
                                                {getCategoryLabel(item.category)}
                                            </Badge>
                                        </TableCell>
                                        <TableCell className="text-muted-foreground text-xs max-w-xs truncate">
                                            <span lang={contentLang} dir={contentDir}>
                                                {language === 'ar' ? (item.description_ar || item.description) : item.description}
                                            </span>
                                        </TableCell>
                                        <TableCell>
                                            <div className="flex items-center gap-1.5 flex-wrap">
                                                {nonEmptySocials(item).map(([plat, url]) => {
                                                    const visual = socialVisual(plat);
                                                    return (
                                                        <a
                                                            key={plat}
                                                            href={url}
                                                            target="_blank"
                                                            rel="noopener noreferrer"
                                                            className={`p-1.5 rounded-lg border border-border/40 bg-muted/40 text-muted-foreground transition-all duration-200 hover:scale-105 ${visual.hoverClass}`}
                                                            title={socialPlatformLabel(plat, language === 'ar' ? 'ar' : 'en')}
                                                            aria-label={socialLinkLabel(plat, item)}
                                                        >
                                                            <visual.Icon className={`w-4 h-4 ${visual.iconClass}`} aria-hidden="true" />
                                                        </a>
                                                    );
                                                })}
                                            </div>
                                        </TableCell>
                                        <TableCell className="text-end">
                                            <div className="flex items-center justify-end gap-1.5">
                                                <Button
                                                    type="button"
                                                    variant="ghost"
                                                    size="icon"
                                                    onClick={() => openEditSuggestion(item)}
                                                    aria-label={`اقتراح تعديل — ${item.name_ar || item.name}`}
                                                    title="اقتراح تعديل"
                                                    className="h-8 w-8 text-muted-foreground hover:text-primary"
                                                >
                                                    <PencilLine className="h-4 w-4" aria-hidden="true" />
                                                </Button>
                                                {canEditEntries && (
                                                    <a
                                                        href={`/admin/syofficial?edit=${item.id}`}
                                                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-secondary text-secondary-foreground hover:bg-primary hover:text-primary-foreground text-xs font-bold transition-colors"
                                                    >
                                                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                                        تعديل
                                                    </a>
                                                )}
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                )}
                            />
                        )}
                        <ProgressiveListFooter
                            hasMore={progressive.hasMore}
                            remaining={progressive.remaining}
                            onShowMore={progressive.showMore}
                            sentinelRef={progressive.sentinelRef}
                        />
                    </>
                )}

                {progressive.hasMore && (
                    <section
                        aria-labelledby="all-syofficial-index-heading"
                        className="mt-10 border-t border-border pt-8 [content-visibility:auto] [contain-intrinsic-size:auto_600px]"
                    >
                        <div className="mb-4 flex items-center justify-between gap-2">
                            <h2
                                id="all-syofficial-index-heading"
                                lang={ui.lang}
                                dir={ui.dir}
                                className="text-lg font-bold text-foreground"
                            >
                                {t.indexHeading}
                            </h2>
                            <span className="text-xs tabular-nums text-muted-foreground">
                                {language === 'ar' ? `${orderedFiltered.length} جهة` : `${orderedFiltered.length}`}
                            </span>
                        </div>
                        <ul className="grid grid-cols-1 gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 [&_a]:inline-block [&_a]:max-w-full [&_a]:truncate [&_a]:py-0.5 [&_a]:font-medium [&_a]:text-foreground [&_a]:underline-offset-4 [&_a:hover]:text-primary [&_a:hover]:underline [&_a:focus-visible]:outline-none [&_a:focus-visible]:ring-2 [&_a:focus-visible]:ring-ring">
                            {orderedFiltered.map((item) => {
                                const displayName = (language === 'ar' ? item.name_ar || item.name : item.name || item.name_ar).trim() || item.id;
                                const rawWebsite = item.socials?.website?.trim();
                                const website = rawWebsite && /^https?:\/\//i.test(rawWebsite) ? rawWebsite : null;
                                return (
                                    <li key={item.id} className="min-w-0">
                                        {item.ministry_slug ? (
                                            <Link
                                                href={`/ministries/${item.ministry_slug}`}
                                                lang={contentLang}
                                                dir={contentDir}
                                            >
                                                {displayName}
                                            </Link>
                                        ) : website ? (
                                            <a
                                                href={website}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                lang={contentLang}
                                                dir={contentDir}
                                            >
                                                {displayName}
                                            </a>
                                        ) : (
                                            <span
                                                lang={contentLang}
                                                dir={contentDir}
                                                className="inline-block max-w-full truncate py-0.5 font-medium text-foreground"
                                            >
                                                {displayName}
                                            </span>
                                        )}
                                    </li>
                                );
                            })}
                        </ul>
                    </section>
                )}
            </PageBody>

            {suggestionOpen && (
                <React.Suspense fallback={null}>
                    <DirectorySuggestionDialog
                        module="syofficial"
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
