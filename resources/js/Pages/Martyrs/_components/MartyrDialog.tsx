import { useRef } from 'react';
import { ExternalLink, PencilLine } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/Components/ui/dialog';
import { governorateLabel, type RegisterEntry } from '@/Domain/martyrs/martyrs';
import { Honorific } from './Honorific';
import { Portrait } from './Portrait';

/** A person's full record: the facts, where they come from, and the way to correct them. */
export function MartyrDialog({
    entry,
    onClose,
    onCorrect,
}: {
    entry: RegisterEntry | null;
    onClose: () => void;
    onCorrect: (entry: RegisterEntry) => void;
}) {
    const openedFrom = useRef<Element | null>(null);
    if (!entry) return null;

    const facts = [
        ['المحافظة', governorateLabel(entry.governorate)],
        ['مكان الاستشهاد', entry.place],
        ['تاريخ الاستشهاد', entry.date],
    ].filter((fact): fact is [string, string] => Boolean(fact[1]));

    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            <DialogContent
                className="max-h-[90dvh] overflow-y-auto sm:max-w-lg"
                dir="rtl"
                onOpenAutoFocus={() => {
                    openedFrom.current = document.activeElement;
                }}
                onCloseAutoFocus={() => {
                    // Without a trigger Radix leaves the focus on the page; the correction form keeps its own.
                    if (document.activeElement !== document.body) return;
                    if (openedFrom.current instanceof HTMLElement) openedFrom.current.focus({ preventScroll: true });
                }}
            >
                <DialogHeader className="items-center text-center sm:text-center">
                    <div data-theme="limestone" data-scheme="light" className="martyr-stone martyr-card mt-5 w-full rounded-lg">
                        <Portrait name={entry.name} portrait={entry.portrait} family={entry.family} className={entry.family ? 'mx-auto aspect-auto w-full max-w-96' : 'mx-auto w-48'} />
                        <Honorific title={entry.title} className="h-12 text-2xl" />
                    </div>
                    <DialogTitle className="font-display text-2xl font-extrabold">{entry.name}</DialogTitle>
                    <DialogDescription>
                        {[entry.alias && `الملقب بـ «${entry.alias}»`, entry.role].filter(Boolean).join('، ') || 'من شهداء الثورة'}
                    </DialogDescription>
                </DialogHeader>

                {entry.bio && <p className="text-sm leading-relaxed">{entry.bio}</p>}

                {facts.length > 0 && (
                    <dl className="grid gap-2 border-t border-border pt-3 text-sm">
                        {facts.map(([label, value]) => (
                            <div key={label} className="flex flex-wrap gap-x-2">
                                <dt className="text-muted-foreground">{label}:</dt>
                                <dd className="font-medium">{value}</dd>
                            </div>
                        ))}
                    </dl>
                )}

                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border pt-3">
                    {entry.sources.map((source) => (
                        <a
                            key={source.url}
                            href={source.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-8 items-center gap-1.5 text-sm underline underline-offset-2 hover:text-primary"
                        >
                            {source.name}
                            <ExternalLink className="size-3.5 text-muted-foreground" aria-hidden="true" />
                            <span className="sr-only">(يُفتح في نافذة جديدة)</span>
                        </a>
                    ))}
                    <Button type="button" variant="outline" size="sm" className="ms-auto gap-1.5" onClick={() => onCorrect(entry)}>
                        <PencilLine className="size-4" aria-hidden="true" />
                        طلب تصحيح أو إزالة
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
