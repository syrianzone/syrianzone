import { ExternalLink } from 'lucide-react';
import { SectionHeading } from '@/Components/brand/SectionHeading';
import { ARCHIVES, FIGURE_GROUPS } from '@/Domain/martyrs/references';

/** The estimates, each with who counted and until when, and the archives that hold the names. */
export function FiguresSection() {
    return (
        <>
            <section aria-labelledby="figures" className="grid gap-6">
                <SectionHeading
                    id="figures"
                    className="[&_h2]:scroll-mt-24"
                    description="لا يوجد رقم نهائي لعدد الشهداء والمفقودين. هذه تقديرات الجهات التي وثّقت، ويختلف ما تعدّه كل جهة ومدة عملها، فلا تُجمع أرقامها معاً."
                >
                    الأرقام تقديرية
                </SectionHeading>
                {FIGURE_GROUPS.map((group) => (
                    <div key={group.key} className="grid gap-4 border-t border-border pt-5 lg:grid-cols-[12rem_minmax(0,1fr)]">
                        <h3 className="font-display text-lg font-bold">{group.title}</h3>
                        <ul className="grid gap-x-8 gap-y-6 sm:grid-cols-2">
                            {group.figures.map((figure) => (
                                <li key={figure.value}>
                                    <p className="font-display text-3xl font-extrabold tabular-nums leading-tight">
                                        <bdi>{figure.value}</bdi>
                                    </p>
                                    <p className="text-sm font-medium leading-relaxed">{figure.label}</p>
                                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                                        {figure.detail}. المصدر:{' '}
                                        <a href={figure.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-foreground">
                                            {figure.source}
                                            <span className="sr-only"> (يُفتح في نافذة جديدة)</span>
                                        </a>
                                    </p>
                                </li>
                            ))}
                        </ul>
                    </div>
                ))}
            </section>

            <section aria-labelledby="archives" className="grid gap-4">
                <SectionHeading id="archives" description="فاتت هذه الصفحة مئات الآلاف من الأسماء. تحفظها هذه الجهات، ويمكنك البحث لديها.">
                    حيث تُحفظ بقية الأسماء
                </SectionHeading>
                <ul className="grid gap-x-8 sm:grid-cols-2">
                    {ARCHIVES.map((archive) => (
                        <li key={archive.url} className="border-b border-border">
                            <a href={archive.url} target="_blank" rel="noopener noreferrer" className="group flex items-center gap-3 py-3">
                                <span className="min-w-0 flex-1">
                                    <span className="block text-sm font-bold group-hover:underline">{archive.name}</span>
                                    <span className="block text-xs leading-relaxed text-muted-foreground">{archive.detail}</span>
                                </span>
                                <ExternalLink className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                                <span className="sr-only">(يُفتح في نافذة جديدة)</span>
                            </a>
                        </li>
                    ))}
                </ul>
            </section>
        </>
    );
}
