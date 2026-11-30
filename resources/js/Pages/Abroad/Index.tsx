import { Link } from '@inertiajs/react';
import { ChevronLeft, Globe2 } from 'lucide-react';
import MainLayout from '@/Layouts/MainLayout';
import { CardGrid, PageBody, PageHeader } from '@/Components/layout';
import { formatGregorianSyrianShort } from '@/Lib/syrian-date';
import { EditorialNote } from './_components/EditorialNote';
import { ResourceSections } from './_components/ResourceSections';
import { resourceCountLabel } from './_lib/plural';
import type { AbroadCountry, AbroadResource } from './_lib/types';

interface AbroadIndexProps {
    countries: AbroadCountry[];
    globalResources: AbroadResource[];
    verifiedAt: string | null;
    missionsSourceUrl: string;
}

function missionLabel(count: number): string {
    if (count === 0) return 'بلا بعثة سورية في قائمة الخارجية';
    if (count === 1) return 'بعثة سورية واحدة';
    if (count === 2) return 'بعثتان سوريتان';
    return `${count} بعثات سورية`;
}

export default function AbroadIndex({ countries, globalResources, verifiedAt, missionsSourceUrl }: AbroadIndexProps) {
    return (
        <MainLayout>
            <div dir="rtl">
                <PageHeader
                    title="دليل السوريين في الخارج"
                    description="البعثات السورية والجهات الحكومية ومكاتب الأمم المتحدة ومنظمات المساعدة القانونية في بلد إقامتك، مع تاريخ آخر تحقق من كل رابط."
                />

                <PageBody className="grid gap-10">
                    <section aria-labelledby="abroad-countries" className="grid gap-3.5">
                        <div className="flex flex-wrap items-end justify-between gap-2">
                            <h2 id="abroad-countries" className="font-display text-xl font-extrabold text-foreground">
                                اختر بلد الإقامة
                            </h2>
                            {verifiedAt && (
                                <p className="text-xs text-muted-foreground">
                                    آخر تحقق من الروابط:{' '}
                                    <time dateTime={verifiedAt}>{formatGregorianSyrianShort(verifiedAt)}</time>
                                </p>
                            )}
                        </div>
                        <CardGrid columns={4}>
                            {countries.map((country) => (
                                // A single-destination card: one native link wrapping the article.
                                <Link
                                    key={country.slug}
                                    href={`/abroad/${country.slug}`}
                                    className="group rounded-[calc(var(--radius)+4px)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                                >
                                    <article className="flex h-full items-center justify-between gap-3 rounded-[calc(var(--radius)+4px)] border border-border bg-card p-4 transition-colors group-hover:border-primary/50">
                                        <div className="min-w-0">
                                            <h3 className="font-display text-lg font-extrabold text-foreground">
                                                السوريون في {country.name_ar}
                                            </h3>
                                            <p className="mt-0.5 text-xs text-muted-foreground">
                                                {resourceCountLabel(country.resource_count)} ·{' '}
                                                {missionLabel(country.mission_count)}
                                            </p>
                                        </div>
                                        <ChevronLeft
                                            className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:-translate-x-0.5"
                                            aria-hidden="true"
                                        />
                                    </article>
                                </Link>
                            ))}
                        </CardGrid>
                        <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                            <Globe2 className="size-3.5" aria-hidden="true" />
                            نضيف بلداناً أخرى بعد التحقق من مصادرها.
                        </p>
                    </section>

                    <section aria-labelledby="abroad-global" className="grid gap-5">
                        <div>
                            <h2 id="abroad-global" className="font-display text-2xl font-extrabold text-foreground">
                                لكل السوريين في الخارج
                            </h2>
                            <p className="mt-1 max-w-[62ch] text-sm text-muted-foreground">
                                جهات تخدم السوريين في أي بلد: الوزارات والهيئات السورية، ومنظمات الأمم المتحدة، وجهات
                                البحث عن المفقودين.
                            </p>
                        </div>
                        <ResourceSections resources={globalResources} headingLevel="h3" />
                    </section>

                    <EditorialNote missionsSourceUrl={missionsSourceUrl} />
                </PageBody>
            </div>
        </MainLayout>
    );
}
