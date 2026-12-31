import React, { Suspense, useMemo, useState } from 'react';
import { Link } from '@inertiajs/react';
import { PencilLine } from 'lucide-react';
import MainLayout from '@/Layouts/MainLayout';
import { EmptyState, PageBody, PageHeader } from '@/Components/layout';
import { Button } from '@/Components/ui/button';
import { FilterChip } from '@/Components/ui/filter-chip';
import { ABROAD_TOPICS } from '@/Domain/abroad/vocabulary';
import type { SuggestionCategoryOption, SuggestionTargetOption } from '@/Domain/suggestions/types';
import { formatGregorianSyrianShort } from '@/Lib/syrian-date';
import { EditorialNote } from './_components/EditorialNote';
import { ResourceSections } from './_components/ResourceSections';
import { resourceCountLabel } from './_lib/plural';
import type { AbroadCountry, AbroadResource } from './_lib/types';

const DirectorySuggestionDialog = React.lazy(() => import('@/Domain/suggestions/DirectorySuggestionDialog'));

interface AbroadShowProps {
    country: AbroadCountry;
    resources: AbroadResource[];
    countries: AbroadCountry[];
    missionsSourceUrl: string;
    /** When the MOFA missions page was last checked (YYYY-MM-DD). */
    missionsCheckedAt: string | null;
}

export default function AbroadShow({
    country,
    resources,
    countries,
    missionsSourceUrl,
    missionsCheckedAt,
}: AbroadShowProps) {
    const [topic, setTopic] = useState<string | null>(null);
    const [arabicOnly, setArabicOnly] = useState(false);
    const [suggestionOpen, setSuggestionOpen] = useState(false);
    const [suggestionTarget, setSuggestionTarget] = useState<SuggestionTargetOption | null>(null);

    const suggestionTargets = useMemo<SuggestionTargetOption[]>(
        () =>
            resources.map((r) => ({
                id: r.slug,
                label: r.name_ar,
                subtitle: r.publisher ?? r.name_original ?? null,
            })),
        [resources],
    );

    const suggestionCategories = useMemo<SuggestionCategoryOption[]>(
        () => [
            ...countries.map((c) => ({ id: c.slug, label: c.name_ar })),
            { id: 'global', label: 'لكل السوريين في الخارج' },
        ],
        [countries],
    );

    const openSuggestGeneral = () => {
        setSuggestionTarget(null);
        setSuggestionOpen(true);
    };

    const openSuggestEdit = (resource: AbroadResource) => {
        setSuggestionTarget({
            id: resource.slug,
            label: resource.name_ar,
            subtitle: resource.publisher ?? resource.name_original ?? null,
        });
        setSuggestionOpen(true);
    };

    // Only the topics this country's resources actually cover, in vocabulary order.
    const topics = useMemo(
        () => ABROAD_TOPICS.filter((t) => resources.some((r) => r.topics.includes(t.key))),
        [resources],
    );

    const shown = useMemo(
        () =>
            resources.filter(
                (r) => (topic === null || r.topics.includes(topic)) && (!arabicOnly || r.languages.includes('ar')),
            ),
        [resources, topic, arabicOnly],
    );

    const filtered = topic !== null || arabicOnly;

    const noMission = (
        <p className="rounded-[calc(var(--radius)+4px)] border border-dashed border-border bg-card/40 p-4 text-sm leading-relaxed text-muted-foreground">
            لا تذكر{' '}
            <a
                href={missionsSourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-foreground underline underline-offset-2"
            >
                قائمة البعثات في موقع وزارة الخارجية والمغتربين
            </a>{' '}
            بعثةً سورية في {country.name_ar}
            {missionsCheckedAt && (
                <>
                    {' '}
                    (آخر تحقق: <time dateTime={missionsCheckedAt}>{formatGregorianSyrianShort(missionsCheckedAt)}</time>)
                </>
            )}
            .
        </p>
    );

    return (
        <MainLayout>
            <div dir="rtl">
                <PageHeader
                    breadcrumbs={[
                        { label: 'دليل السوريين في الخارج', href: '/abroad' },
                        { label: country.name_ar },
                    ]}
                    title={`السوريون في ${country.name_ar}`}
                    description={`البعثات السورية والجهات الحكومية ومنظمات المساعدة التي تخدم السوريين في ${country.name_ar}، مع تاريخ آخر تحقق من كل رابط.`}
                    actions={
                        <Button type="button" variant="outline" size="sm" onClick={openSuggestGeneral} className="gap-1.5">
                            <PencilLine className="size-4" aria-hidden="true" />
                            <span>اقتراح تعديل</span>
                        </Button>
                    }
                    divider
                />

                <PageBody className="grid gap-8 pt-6">
                    <div role="group" aria-label="تصفية المصادر" className="flex flex-wrap items-center gap-2">
                        <FilterChip active={topic === null} onClick={() => setTopic(null)}>
                            كل المواضيع
                        </FilterChip>
                        {topics.map((t) => (
                            <FilterChip
                                key={t.key}
                                active={topic === t.key}
                                onClick={() => setTopic(topic === t.key ? null : t.key)}
                            >
                                {t.labelAr}
                            </FilterChip>
                        ))}
                        <span className="mx-1 h-5 w-px bg-border" aria-hidden="true" />
                        <FilterChip active={arabicOnly} onClick={() => setArabicOnly(!arabicOnly)} variant="saffron">
                            بالعربية فقط
                        </FilterChip>
                    </div>

                    <p className="sr-only" aria-live="polite">
                        {`المعروض: ${shown.length} من أصل ${resourceCountLabel(resources.length)}`}
                    </p>

                    {shown.length === 0 ? (
                        <EmptyState
                            title="لم نجد مصادر بهذا الاختيار"
                            description="اختر موضوعاً آخر أو ألغِ خيار «بالعربية فقط»."
                        />
                    ) : (
                        <ResourceSections
                            resources={shown}
                            emptyKind={filtered ? undefined : { mission: noMission }}
                            onSuggestEdit={openSuggestEdit}
                        />
                    )}

                    <nav aria-labelledby="abroad-more" className="grid gap-2.5 border-t border-border pt-6">
                        <h2 id="abroad-more" className="font-display text-lg font-extrabold text-foreground">
                            بلدان أخرى
                        </h2>
                        <ul className="flex flex-wrap gap-2">
                            {countries
                                .filter((c) => c.slug !== country.slug)
                                .map((c) => (
                                    <li key={c.slug}>
                                        <Link
                                            href={`/abroad/${c.slug}`}
                                            className="inline-flex h-9 items-center rounded-md border border-border bg-card px-3 text-sm transition-colors hover:border-primary/50"
                                        >
                                            {c.name_ar}
                                        </Link>
                                    </li>
                                ))}
                            <li>
                                <Link
                                    href="/abroad"
                                    className="inline-flex h-9 items-center rounded-md px-3 text-sm text-primary underline underline-offset-2"
                                >
                                    مصادر لكل السوريين في الخارج
                                </Link>
                            </li>
                        </ul>
                    </nav>

                    <EditorialNote missionsSourceUrl={missionsSourceUrl} />
                </PageBody>
            </div>

            {suggestionOpen && (
                <Suspense fallback={null}>
                    <DirectorySuggestionDialog
                        module="abroad"
                        open={suggestionOpen}
                        onOpenChange={setSuggestionOpen}
                        defaultKind={suggestionTarget ? 'edit' : 'add'}
                        fixedTarget={suggestionTarget}
                        targets={suggestionTargets}
                        categories={suggestionCategories}
                        defaultCategoryId={country.slug}
                    />
                </Suspense>
            )}
        </MainLayout>
    );
}
