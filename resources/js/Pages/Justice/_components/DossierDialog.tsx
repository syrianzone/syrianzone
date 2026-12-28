import { useRef } from 'react';
import { ExternalLink, PencilLine, User } from 'lucide-react';
import { Badge } from '@/Components/ui/badge';
import { Button } from '@/Components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
} from '@/Components/ui/dialog';
import type { SuggestionTargetOption } from '@/Domain/suggestions/types';
import { formatGregorianSyrianShort } from '@/Lib/syrian-date';
import { cn } from '@/Lib/utils';
import { SUITS, type DeckCardItem } from '../PlayingCard';
import { SectDetail } from '../SectDetail';
import type { JusticeSectionKey } from '../_lib/targets';
import { VerdictBadge, type VerdictCategory, type VerdictPresence } from './VerdictBadge';

export interface DossierVerdictSource {
    label: string;
    url: string;
}

export interface DossierVerdict {
    id: string;
    date: string;
    name: string;
    role: string;
    sect?: string | null;
    verdictLabel: string;
    verdictCategory: VerdictCategory;
    presence: VerdictPresence;
    court: string;
    summary: string;
    channel: string;
    sources: DossierVerdictSource[];
}

export interface DossierIndividual {
    name: string;
    role: string;
    sect?: string | null;
    photo: string | null;
}

export interface DossierTarget {
    name: string;
    role: string;
    sect?: string | null;
    photo: string | null;
    card?: DeckCardItem;
    verdict?: DossierVerdict;
    detained?: DossierIndividual;
    targetOption: SuggestionTargetOption;
    section: JusticeSectionKey;
}

export interface DossierDialogProps {
    dossier: DossierTarget | null;
    onClose: () => void;
    onSuggest: (dossier: DossierTarget, returnFocusTo: HTMLElement | null) => void;
    detaineesSource: string;
    detaineesUpdatedAr: string;
    researchSource: string;
    researchUrl: string;
}

export function DossierDialog({
    dossier,
    onClose,
    onSuggest,
    detaineesSource,
    detaineesUpdatedAr,
    researchSource,
    researchUrl,
}: DossierDialogProps) {
    const openedFrom = useRef<Element | null>(null);
    const transitioningToSuggest = useRef(false);

    if (!dossier) return null;

    const showSecondaryDetainedNote = Boolean(
        dossier.verdict &&
            dossier.detained &&
            dossier.detained.role.trim() &&
            dossier.detained.role.trim() !== dossier.verdict.role.trim(),
    );

    const handleSuggest = () => {
        transitioningToSuggest.current = true;
        const opener = openedFrom.current instanceof HTMLElement ? openedFrom.current : null;
        onSuggest(dossier, opener);
    };

    return (
        <Dialog open onOpenChange={(open) => !open && onClose()}>
            <DialogContent
                dir="rtl"
                className="flex max-h-[90dvh] flex-col gap-0 overflow-hidden rounded-2xl border-border/80 bg-card p-0 sm:max-w-xl"
                onOpenAutoFocus={() => {
                    transitioningToSuggest.current = false;
                    openedFrom.current = document.activeElement;
                }}
                onCloseAutoFocus={(event) => {
                    if (transitioningToSuggest.current) {
                        transitioningToSuggest.current = false;
                        event.preventDefault();
                        return;
                    }
                    if (openedFrom.current instanceof HTMLElement && openedFrom.current.isConnected) {
                        event.preventDefault();
                        openedFrom.current.focus({ preventScroll: true });
                    }
                }}
            >
                <DialogHeader className="border-b border-border/60 bg-muted/20 px-6 py-5 pe-12 text-start">
                    <div className="flex items-start gap-4">
                        {dossier.photo ? (
                            <img
                                src={dossier.photo}
                                alt=""
                                className="h-16 w-16 shrink-0 rounded-xl bg-muted object-cover sm:h-20 sm:w-20"
                            />
                        ) : (
                            <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground sm:h-20 sm:w-20">
                                <User className="h-7 w-7 sm:h-8 sm:w-8" aria-hidden="true" />
                            </div>
                        )}
                        <div className="min-w-0 flex-1 space-y-1">
                            {dossier.card && (
                                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                    <span
                                        dir="ltr"
                                        className={cn(
                                            'rounded border border-border bg-muted px-1.5 py-0.5 font-black',
                                            SUITS[dossier.card.suit].isRed
                                                ? 'text-destructive'
                                                : 'text-foreground',
                                        )}
                                    >
                                        {dossier.card.rank}
                                        {SUITS[dossier.card.suit].glyph}
                                    </span>
                                    <span className="text-muted-foreground">
                                        {SUITS[dossier.card.suit].branchTitle}
                                    </span>
                                </div>
                            )}
                            <DialogTitle className="font-display text-lg font-extrabold leading-snug text-foreground">
                                {dossier.name}
                            </DialogTitle>
                            <DialogDescription className="text-xs leading-relaxed text-muted-foreground sm:text-sm">
                                {dossier.role || 'من رموز النظام البائد'}
                            </DialogDescription>
                            <SectDetail sect={dossier.sect} />
                        </div>
                    </div>
                </DialogHeader>

                <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-5">
                    {dossier.verdict ? (
                        <div className="space-y-3 rounded-xl bg-muted/35 p-4">
                            <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-bold text-foreground">
                                    {dossier.verdict.verdictCategory === 'trial'
                                        ? 'سجل المحاكمة'
                                        : 'الحكم القضائي الموثّق'}
                                </span>
                                <span className="text-xs text-muted-foreground tabular-nums">
                                    {formatGregorianSyrianShort(dossier.verdict.date)}
                                </span>
                            </div>

                            <VerdictBadge
                                category={dossier.verdict.verdictCategory}
                                label={dossier.verdict.verdictLabel}
                                presence={dossier.verdict.presence}
                            />

                            <div className="text-xs text-muted-foreground">
                                <strong className="text-foreground">المحكمة:</strong>{' '}
                                {dossier.verdict.court}
                            </div>

                            <p className="text-sm leading-relaxed text-foreground">
                                {dossier.verdict.summary}
                            </p>

                            {dossier.verdict.sources.length > 0 && (
                                <div className="space-y-1.5 border-t border-border pt-3">
                                    <div className="text-xs font-semibold text-muted-foreground">
                                        المصادر الرسمية المباشرة:
                                    </div>
                                    {dossier.verdict.sources.map((src) => (
                                        <a
                                            key={src.url}
                                            href={src.url}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="flex items-center justify-between rounded-lg bg-card px-3 py-2 text-xs font-medium text-primary transition-colors hover:bg-muted/50"
                                        >
                                            <span>
                                                {src.label}
                                                <span className="sr-only"> (يُفتح في نافذة جديدة)</span>
                                            </span>
                                            <ExternalLink
                                                className="h-3.5 w-3.5 shrink-0"
                                                aria-hidden="true"
                                            />
                                        </a>
                                    ))}
                                    <a
                                        href={researchUrl}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="flex items-center justify-between rounded-lg bg-background/70 px-3 py-2 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                                    >
                                        <span>
                                            رصد وتوثيق: {researchSource} (jard.chat)
                                            <span className="sr-only"> (يُفتح في نافذة جديدة)</span>
                                        </span>
                                        <ExternalLink
                                            className="h-3.5 w-3.5 shrink-0"
                                            aria-hidden="true"
                                        />
                                    </a>
                                </div>
                            )}
                        </div>
                    ) : dossier.detained ? (
                        <div className="space-y-2 rounded-xl bg-muted/35 p-4">
                            <Badge variant="secondary" className="font-bold">
                                موقوف لدى وزارة الداخلية
                            </Badge>
                            <p className="text-xs leading-relaxed text-muted-foreground">
                                مدرج ضمن قائمة الموقوفين المعلنة من {detaineesSource} حتى{' '}
                                {detaineesUpdatedAr}، ولم يصدر بحقه حكم قضائي معلن في السجل حتى
                                الآن.
                            </p>
                        </div>
                    ) : (
                        <div className="space-y-2 rounded-xl bg-muted/35 p-4">
                            <Badge variant="outline" className="font-semibold">
                                غير مدرج في قوائم التوقيف أو الأحكام
                            </Badge>
                            <p className="text-xs leading-relaxed text-muted-foreground">
                                مدرج ضمن هيكلية النظام البائد، ولم يُعلن رسمياً عن توقيفه أو صدور
                                حكم قضائي بحقه في السجلات المرصودة حتى الآن.
                            </p>
                        </div>
                    )}

                    {showSecondaryDetainedNote && dossier.detained && (
                        <div className="rounded-xl border border-border/70 bg-muted/20 p-3.5 text-xs">
                            <div className="font-semibold text-foreground">
                                ورود الاسم في قائمة الموقوفين ({detaineesSource} · {detaineesUpdatedAr})
                            </div>
                            <p className="mt-1 leading-relaxed text-muted-foreground">
                                {dossier.detained.role}
                            </p>
                        </div>
                    )}
                </div>

                <DialogFooter className="flex-row flex-wrap items-center justify-between gap-2 border-t border-border/60 bg-muted/15 px-6 py-4 sm:justify-between">
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="gap-1.5"
                        onClick={handleSuggest}
                    >
                        <PencilLine className="h-4 w-4" aria-hidden="true" />
                        أبلغ عن خطأ أو اقترح تحديثاً
                    </Button>
                    <Button type="button" variant="ghost" size="sm" onClick={onClose}>
                        إغلاق
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
}
