import { Link } from '@inertiajs/react';
import { ChevronLeft } from 'lucide-react';
import { FIGURES, sourceOf } from '@/Domain/liberation/story';
import { SITE_MODULES } from '@/Lib/siteModules';

const listed = (section?: string) => section !== undefined && SITE_MODULES.some(({ href }) => href === section);

/** The battle in four numbers. The martyrs' number opens their names, whenever the site shows them. */
export function Figures() {
    return (
        <dl className="grid grid-cols-2 gap-x-6 gap-y-8 lg:grid-cols-4">
            {FIGURES.map(({ value, unit, label, detail, source, names }) => (
                <div key={value} className="group relative flex flex-col border-s-2 border-sz-node ps-4">
                    <dt className="order-2 mt-1">
                        <span className="block font-semibold">{label}</span>
                        <span className="mt-1 block text-sm text-muted-foreground">{detail}</span>
                        {listed(names) ? (
                            // The link covers the whole number.
                            <Link href={`${names}#deterrence`} className="mt-1 inline-flex items-center gap-1 text-sm font-semibold text-primary underline-offset-4 after:absolute after:inset-0 after:-m-2 after:rounded-xl group-hover:underline focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-ring">
                                اقرأ أسماءهم
                                <ChevronLeft className="size-4 transition-transform group-hover:-translate-x-1 motion-reduce:transition-none" aria-hidden="true" />
                            </Link>
                        ) : (
                            <a href={sourceOf(source).url} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-xs text-muted-foreground underline decoration-border underline-offset-4 hover:decoration-current">
                                {sourceOf(source).name}
                                <span className="sr-only"> (يُفتح في نافذة جديدة)</span>
                            </a>
                        )}
                    </dt>
                    <dd className="order-1 font-display text-4xl font-extrabold leading-none sm:text-5xl">
                        {value} <span className="text-lg font-bold sm:text-xl">{unit}</span>
                    </dd>
                </div>
            ))}
        </dl>
    );
}
