import { ChevronDown } from 'lucide-react';
import { BEATS, CHAPTERS, chapterDatesAr, currentIndex, dateAr, SOURCES, sourceOf } from '@/Domain/liberation/story';

const link = 'underline decoration-border underline-offset-4 hover:decoration-current';
const box = 'group rounded-2xl border border-border bg-card';
const summary = 'flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 font-display text-lg font-bold sm:px-6 [&::-webkit-details-marker]:hidden';

function Source({ id }: { id: string }) {
    const source = sourceOf(id);
    return (
        <a href={source.url} target="_blank" rel="noopener noreferrer" className={link}>
            {source.name}
            <span className="sr-only"> (يُفتح في نافذة جديدة)</span>
        </a>
    );
}

/** The story in words with the source of every line, and what the map cannot say. */
export function Record() {
    return (
        <div className="grid gap-3">
            <details className={box}>
                <summary className={summary}>
                    الحكاية مكتوبة، ولكل سطر مصدره
                    <ChevronDown className="size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
                </summary>
                <div className="grid gap-6 border-t border-border px-4 py-5 sm:px-6">
                    {CHAPTERS.map(({ id, title }, i) => (
                        <section key={id} aria-labelledby={`chapter-${id}`}>
                            <h3 id={`chapter-${id}`} className="font-display text-lg font-extrabold">{title}</h3>
                            <p className="text-sm text-muted-foreground">{chapterDatesAr(i)}</p>
                            <ul className="mt-2 grid gap-2">
                                {BEATS.filter((beat) => currentIndex(CHAPTERS, beat.t) === i).map((beat) => (
                                    <li key={beat.at} className="grid gap-x-4 sm:grid-cols-[11rem_minmax(0,1fr)]">
                                        <span className="text-sm leading-7 text-muted-foreground">{beat.when ?? dateAr(beat.t)}</span>
                                        <span className="leading-7">
                                            {beat.text}{' '}
                                            <span className="text-xs text-muted-foreground"><Source id={beat.source} /></span>
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        </section>
                    ))}
                </div>
            </details>
            <details className={box}>
                <summary className={summary}>
                    المصادر، وكيف رُسمت الخريطة
                    <ChevronDown className="size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
                </summary>
                <div className="grid gap-5 border-t border-border px-4 py-5 sm:px-6">
                    <ul className="list-disc space-y-1.5 ps-5 leading-7 marker:text-muted-foreground">
                        <li>الخطوط تقريبية: ساعات تحرير نحو 190 موقعاً موثّقاً، وما بينها مُقدَّر من أقربها. الكرّ والفرّ خلال المعارك لا يظهر.</li>
                        <li>الجولان محتل منذ 1967، والمنطقة العازلة منذ 8 كانون الأول 2024، ومناطق من السويداء خارج سيطرة الدولة منذ تموز 2025. لذلك تظهر على الخريطة بلون مختلف.</li>
                        <li>التضاريس حقيقية من بيانات الارتفاع المفتوحة، وارتفاعها مبالغ فيه لتُرى.</li>
                        <li>صوت الراوي مولّد بالذكاء الاصطناعي، ويروي ما تقوله العبارات المكتوبة ومصادرها.</li>
                    </ul>
                    <ul className="grid gap-x-8 gap-y-3 sm:grid-cols-2">
                        {SOURCES.map((source) => (
                            <li key={source.id}>
                                <Source id={source.id} />
                                <span className="block text-sm text-muted-foreground">{source.for}</span>
                            </li>
                        ))}
                    </ul>
                </div>
            </details>
        </div>
    );
}
