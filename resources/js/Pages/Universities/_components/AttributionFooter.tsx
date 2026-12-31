import { ExternalLink, Info } from 'lucide-react';
import type { UniversityMeta } from '@/Domain/universities/types';

export function AttributionFooter({ meta }: { meta: UniversityMeta }) {
    return (
        <footer className="space-y-3 rounded-2xl border border-border bg-muted/30 p-4 text-xs leading-relaxed text-muted-foreground sm:p-5">
            {meta.fees_disclaimer_ar && (
                <p className="flex items-start gap-2 text-foreground/90">
                    <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                    <span>
                        <strong className="font-semibold text-foreground">ملاحظة حول الرسوم والأقساط: </strong>
                        {meta.fees_disclaimer_ar}
                        {meta.fees_academic_year ? ` (العام الدراسي ${meta.fees_academic_year}).` : ''}
                    </span>
                </p>
            )}

            {meta.attribution && (
                <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 border-t border-border/70 pt-3">
                    <span>{meta.attribution.noteAr}</span>
                    <span>بإشراف وتطوير</span>
                    <a
                        href={meta.attribution.repoUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-primary underline underline-offset-4 hover:no-underline"
                    >
                        <span>
                            {meta.attribution.project} ({meta.attribution.authorHandle})
                        </span>
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                    {meta.last_reviewed && (
                        <span className="text-muted-foreground">
                            · آخر مراجعة:{' '}
                            <span dir="ltr" className="font-mono tabular-nums">
                                {meta.last_reviewed}
                            </span>
                        </span>
                    )}
                </p>
            )}
        </footer>
    );
}
